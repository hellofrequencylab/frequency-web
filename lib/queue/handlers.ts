// Shared queue job handlers — used by the cron drain (/api/cron/process-queue)
// AND by the manual "send now" Studio action, so both run identical send logic.

import { RELAY_ASSIGNMENT_KIND, runRelayAssignment } from '@/lib/comms/relay-recovery'
import { DONATION_REFUND_KIND, runDonationRefund } from '@/lib/billing/space-donation-checkout'
import { ORDER_REFUND_KIND, safeRefundJob } from '@/lib/commerce/refund-recovery'
import { BOOKING_REFUND_KIND, runBookingRefund } from '@/lib/commerce/booking-refund'
import type { JobHandler } from '@/lib/queue/outbox'
import { sendPushToProfile, type PushPayload } from '@/lib/push'
import { sendRawEmail, type EmailAttachment } from '@/lib/email'
import { readEmailDeliveryContext } from '@/lib/comms/email-delivery-contract'
import { sendRawSms } from '@/lib/comms/sms-send'
import { smsProvider } from '@/lib/comms/sms'
import { recordContactInteraction } from '@/lib/crm/interactions'
import type { SendCategory } from '@/lib/comms/send-gate'
import { RESEARCH_JOB_KIND, researchHandler } from '@/lib/importer/queue'
import { BOOKING_FOLLOW_UP_KIND, BOOKING_REMINDER_KIND, runBookingFollowUp, runBookingReminder } from '@/lib/spaces/booking-notify'
import { SPACE_CAMPAIGN_EMAIL_KIND, runSpaceCampaignEmail } from '@/lib/spaces/email'
import { TICKET_REFUND_KIND, runTicketRefund } from '@/lib/events/cancellation'
import { EVENT_DATE_CHANGED_KIND, runEventDateChanged } from '@/lib/events/date-change'
import { INAPP_JOB_KIND, runHubLadder, runInappNotification } from '@/lib/notifications/inapp'
import { HUB_LADDER_KIND } from '@/lib/notifications/ladder'
import { CONCIERGE_JOB_KIND, runCreatorConciergeStep } from '@/lib/concierge/creator-concierge'
import { WALKTHROUGH_MISSED_KIND, WALKTHROUGH_NUDGE_KIND, runWalkthroughMissed, runWalkthroughNudge } from '@/lib/crm/walkthrough-followups'
import { MEMBERSHIP_ACCESS_KIND, runMembershipAccessSync } from '@/lib/spaces/membership-access-retry'

export const queueHandlers: Record<string, JobHandler> = {
  [RELAY_ASSIGNMENT_KIND]: runRelayAssignment,
  [BOOKING_REFUND_KIND]: payload => safeRefundJob(() => runBookingRefund(payload)),
  order_refund_notice: async (payload) => {
    const { runOrderRefundNotice } = await import('@/lib/billing/sale-refund-notify')
    await runOrderRefundNotice(payload)
  },
  [ORDER_REFUND_KIND]: async (payload) => {
    const { runOrderRefund } = await import('@/lib/commerce/checkout')
    await safeRefundJob(() => runOrderRefund(payload))
  },
  [DONATION_REFUND_KIND]: runDonationRefund,
  // A membership change whose circle or Crew write failed. Re-reads the membership and converges.
  [MEMBERSHIP_ACCESS_KIND]: runMembershipAccessSync,
  // Space campaign send (the drain half of deliverSpaceCampaign). NOT the generic 'email' kind:
  // this one writes the provider id back onto the outreach_sends ledger row so the Space
  // bounce/complaint + engagement webhooks (which match on resend_id) can find the send.
  [SPACE_CAMPAIGN_EMAIL_KIND]: runSpaceCampaignEmail,
  // 1:1 booking reminder (ADR-605 P3). Idempotent: re-reads the booking and no-ops unless it is still
  // confirmed and in the future, so a cancel / reschedule needs no job surgery.
  [BOOKING_REMINDER_KIND]: runBookingReminder,
  // The follow-up after a session (BOOK-020). Idempotent the same way: re-reads the booking, and the
  // lifecycle cap's dedupe key refuses a second send.
  [BOOKING_FOLLOW_UP_KIND]: runBookingFollowUp,
  // The Creator Concierge (LIVE-2670): one scheduling step for one creator who claimed an event.
  // Idempotent by the contact's concierge state; every send re-checks the three switches.
  [CONCIERGE_JOB_KIND]: (p) => runCreatorConciergeStep(p),
  // Walkthrough follow-ups (LIVE-2938): the confirm nudge and the missed-it note. Each re-reads the booking,
  // sends at most once per booking, and no-ops with WALKTHROUGH_FOLLOWUPS_ENABLED off.
  [WALKTHROUGH_NUDGE_KIND]: runWalkthroughNudge,
  [WALKTHROUGH_MISSED_KIND]: runWalkthroughMissed,
  // Smart Business Importer research run (harvest -> extract -> verify), a durable
  // background job (docs/BUSINESS-IMPORTER.md §6.2). Lands the intake in 'review' with a
  // verified, ledgered draft; a soft failure is recorded on the row's status.
  [RESEARCH_JOB_KIND]: researchHandler,
  // Ticket refund for a cancelled event (scan2 L6-04, LIVE-158). payload: { ticketId, eventId }.
  // Idempotent on an already-refunded ticket; throws on a processor refusal so the drain retries
  // and, past the cap, dead-letters instead of leaving a buyer charged in silence.
  [TICKET_REFUND_KIND]: runTicketRefund,
  // An event's date or time changed. payload: { eventId, startsAt, timeZone } as they were before.
  [EVENT_DATE_CHANGED_KIND]: runEventDateChanged,
  // Bell row (the router's in-app channel). payload: { profileId, type, body, actorId?, referenceType?, referenceId? }.
  [INAPP_JOB_KIND]: runInappNotification,
  // The notice ladder's delayed push and email (EMAIL-091).
  [HUB_LADDER_KIND]: runHubLadder,
  // Durable web push. payload: { profileId, payload: PushPayload, category: SendCategory }.
  push: async (p) => {
    const profileId = p.profileId as string
    // Throw (don't silently no-op): a malformed job should surface as a
    // dead-letter for inspection, not be marked done as if it succeeded.
    if (!profileId || !p.payload) throw new Error('push job missing profileId or payload')
    await sendPushToProfile(profileId, p.payload as PushPayload, (p.category as SendCategory) ?? 'dispatches')
  },
  // Durable email (ADR-026). payload: { to, subject, html, text?, headers?, from?, replyTo? }.
  // `from`/`replyTo` carry the per-Space sender identity enqueueEmail serialized
  // (lib/email.ts EmailPayload); dropping them here sent Space outreach from the platform
  // default and routed replies to noreply, so pass them straight through.
  email: async (p, context) => {
    if (!p.to || !p.subject) throw new Error('email job missing to or subject')
    await sendRawEmail({
      deliveryContext: readEmailDeliveryContext(p.deliveryContext),
      to: p.to as string,
      subject: p.subject as string,
      html: (p.html as string) ?? '',
      text: typeof p.text === 'string' ? p.text : undefined,
      headers: (p.headers as Record<string, string> | undefined) ?? undefined,
      from: typeof p.from === 'string' ? p.from : undefined,
      replyTo:
        typeof p.replyTo === 'string' || Array.isArray(p.replyTo)
          ? (p.replyTo as string | string[])
          : undefined,
      // Resend tags (e.g. Email Studio's campaign_id) survive the outbox as serialized JSON;
      // pass them through so they reach Resend and echo back on the webhook for attribution.
      tags: Array.isArray(p.tags) ? (p.tags as { name: string; value: string }[]) : undefined,
      // Attachments (e.g. a booking .ics; base64 content) survive the JSON outbox too.
      attachments: Array.isArray(p.attachments)
        ? (p.attachments as EmailAttachment[])
        : undefined,
    }, context)
  },
  // Durable SMS (ADR-256). payload: { to, body, profileId? }. sendRawSms is itself
  // fail-closed (no-op + null when SMS is not provisioned), so a job drained before
  // the legal track is live simply marks done without touching the provider. On a
  // real send it records an outbound 'sms' touch on the contact timeline (the
  // recipient as the subject). The interaction write is best-effort — a logging
  // failure must never re-send the text — so it never throws back into the drain.
  sms: async (p) => {
    if (!p.to || !p.body) throw new Error('sms job missing to or body')
    const to = p.to as string
    const sid = await sendRawSms({
      to,
      body: p.body as string,
      idempotencyKey: typeof p.idempotencyKey === 'string' ? p.idempotencyKey : null,
    })
    // Only log a touch when something was actually sent (sid present). When SMS is
    // gated, sid is null and there is nothing to record.
    if (sid) {
      const profileId = typeof p.profileId === 'string' ? p.profileId : null
      if (profileId) {
        await recordContactInteraction({
          ownerProfileId: profileId,
          subjectKind: 'profile',
          subjectId: profileId,
          channel: 'sms',
          direction: 'outbound',
          summary: typeof p.body === 'string' ? p.body : null,
          source: 'engagement',
          metadata: { provider: smsProvider(), message_sid: sid, to },
        })
      }
    }
  },
}
