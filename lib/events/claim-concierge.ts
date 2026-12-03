import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { getRootSpaceId } from '@/lib/crm/import/store'
import { captureLead } from '@/lib/crm/lead-capture'
import { createDealForCapturedLead } from '@/lib/crm/lead-deal'
import { leadRecipients, resolveOwner } from '@/lib/crm/lead-notify'
import { enqueueEmail, emailButton, emailShell, EMAIL_P } from '@/lib/email'
import { palette } from '@/lib/theme/palette'
import { CREATOR_CALL_URL } from './creator-call'
import { callSpaceOwner, onCreatorDealClaimed } from '@/lib/crm/creator-deal'
import { startCreatorConcierge } from '@/lib/concierge/creator-concierge'

// A CLAIMED FOUND EVENT IS A WARM CREATOR LEAD (LIVE-2651).
//
// An organizer who claims an event Frequency posted for them is the best lead the platform gets:
// they found their own event live, signed in, and took it. Until now the claim changed one column
// and nobody heard about it (4 claims ever, none followed up). Owner ruling 2026-12-01 (claim
// thread): every claim opens a lead on Frequency's own pipeline and tells the team, and the
// organizer's next step is a free 15-minute walkthrough (owner 2026-12-02, LIVE-2841).
//
// Everything here is BEST-EFFORT and runs AFTER the claim has landed. A failed capture, deal or
// notice never undoes or fails the claim.

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'https://frequencylocal.com'

type Admin = ReturnType<typeof createAdminClient>

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/** An open deal already held for this contact on the root pipeline: a second claimed event from the
 *  same organizer adds to the timeline, not a second card. */
async function openDealFor(admin: Admin, spaceId: string, contactId: string): Promise<string | null> {
  try {
    const { data } = await (admin as unknown as {
      from: (t: string) => {
        select: (c: string) => {
          eq: (k: string, v: string) => {
            eq: (k: string, v: string) => {
              eq: (k: string, v: string) => { limit: (n: number) => Promise<{ data: { id: string }[] | null }> }
            }
          }
        }
      }
    })
      .from('crm_deals')
      .select('id')
      .eq('space_id', spaceId)
      .eq('contact_id', contactId)
      .eq('status', 'open')
      .limit(1)
    return data?.[0]?.id ?? null
  } catch {
    return null
  }
}

interface ClaimedEvent {
  eventId: string
  title: string | null
  slug: string
  claimerProfileId: string
}

/** Open (or reuse) the creator's deal on Frequency's pipeline and tell the team. Never throws. */
export async function onEventClaimed(ev: ClaimedEvent): Promise<{ contactId: string | null; dealId: string | null }> {
  const out = { contactId: null as string | null, dealId: null as string | null }
  try {
    const admin = createAdminClient()
    const spaceId = await getRootSpaceId()
    const claimer = await resolveOwner(admin, ev.claimerProfileId)
    if (!spaceId || !claimer) return out

    const title = (ev.title ?? '').trim() || 'their event'
    const name = claimer.name === 'there' ? null : claimer.name
    const captured = await captureLead({
      spaceId,
      door: 'event',
      email: claimer.email,
      displayName: name,
      where: title,
      label: 'Claimed a found event',
      channel: 'event',
      metadata: { source: 'event_claim', eventId: ev.eventId, slug: ev.slug, profileId: ev.claimerProfileId },
    })
    if (!captured) return out
    out.contactId = captured.contactId

    out.dealId =
      (await openDealFor(admin, spaceId, captured.contactId)) ??
      (await createDealForCapturedLead({
        spaceId,
        contactId: captured.contactId,
        displayName: name,
        email: claimer.email,
        source: 'event_claim',
        // Daniel holds a creator deal until a call has a host (owner card 2026-12-01 23:52Z).
        ownerId: await callSpaceOwner(),
      }))
    // One "Reach out" to-do, due within the hour, so Today holds the team to it (LIVE-2691).
    if (out.dealId) {
      await onCreatorDealClaimed({ spaceId, dealId: out.dealId, contactId: captured.contactId, name, email: claimer.email, eventTitle: title })
    }

    await notifyTeamOfClaim(admin, spaceId, {
      contactId: captured.contactId,
      who: name ?? claimer.email,
      email: claimer.email,
      title,
      eventUrl: `${APP_URL}/events/${ev.slug}`,
    })

    // Vera's scheduling notes (LIVE-2670). Queued now; each one re-checks its switches when it runs.
    await startCreatorConcierge({
      contactId: captured.contactId,
      profileId: ev.claimerProfileId,
      email: claimer.email,
      name,
      eventTitle: title,
    })
  } catch {
    /* best-effort: the claim already stands */
  }
  return out
}

async function notifyTeamOfClaim(
  admin: Admin,
  spaceId: string,
  c: { contactId: string; who: string; email: string; title: string; eventUrl: string },
): Promise<void> {
  // Frequency's own Space has no owner, so this reaches its active team admins (SCAN-1382).
  const recipients = await leadRecipients(admin, spaceId, null)
  for (const profileId of recipients) {
    try {
      await (admin as unknown as {
        from: (t: string) => { insert: (row: Record<string, unknown>) => Promise<{ error: unknown }> }
      })
        .from('notifications')
        .insert({
          recipient_id: profileId,
          type: 'crm_event_claim',
          reference_type: 'contact',
          reference_id: c.contactId,
          body: `${c.who} claimed ${c.title}`,
        })
    } catch {
      /* best-effort */
    }
    try {
      const to = await resolveOwner(admin, profileId)
      if (to) await enqueueEmail(buildClaimNoticeEmail({ ...c, to: to.email, ownerName: to.name }))
    } catch {
      /* best-effort */
    }
  }
}

/** The team's "someone claimed their event" email. PURE. */
function buildClaimNoticeEmail(p: {
  to: string
  ownerName: string
  who: string
  email: string
  title: string
  eventUrl: string
}) {
  const P = (s: string) => `<p data-fq="fq-p" style="${EMAIL_P}color:${palette.text};">${s}</p>`
  const html = emailShell(
    [
      P(`Hi ${escapeHtml(p.ownerName)},`),
      P(`<strong>${escapeHtml(p.who)}</strong> just claimed <strong>${escapeHtml(p.title)}</strong> on Frequency.`),
      P(`Reach them within the hour while it is fresh: ${escapeHtml(p.email)}. They were offered a free 15-minute walkthrough.`),
      emailButton('See their event', p.eventUrl),
    ].join('\n'),
    { text: 'You are receiving this because you are on the Frequency team.', unsubscribe: false },
  )
  const text = [
    `Hi ${p.ownerName},`,
    '',
    `${p.who} just claimed ${p.title} on Frequency.`,
    `Reach them within the hour while it is fresh: ${p.email}. They were offered a free 15-minute walkthrough (${CREATOR_CALL_URL}).`,
    '',
    `See their event: ${p.eventUrl}`,
  ].join('\n')
  return { to: p.to, subject: `${p.who} claimed ${p.title}`, replyTo: p.email, html, text }
}
