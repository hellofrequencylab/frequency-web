// THE GIFT RECEIPT AND THE FUND NOTICE (LIVE-344). Both halves of a settled Space donation.
//
// `recordSpaceDonationFromSession` flipped the gift to `succeeded` and booked the platform fee, and
// nobody heard anything. A donation is the money path with the LEAST other evidence that it
// happened: there is no order to open, no ticket to hold, no membership that changes. The receipt is
// the whole artifact.
//
// TWO READERS, ONE OF WHOM MAY HAVE NO ACCOUNT. Giving needs no account
// (lib/billing/space-donation-checkout.ts), so the donor may be signed out and known only by the
// address Stripe collected. That address goes straight to the outbox, where `sendRawEmail` still
// checks suppression at drain time, exactly as the guest ticket receipt does. The Space's own notice
// always has a profile behind it: the owner.
//
// Each notice has a durable key. Retrying one missing side cannot enqueue the other twice.

import 'server-only'

import { createAdminClient } from '@/lib/supabase/admin'
import { appUrl } from './stripe'
import {
  displayNameFor,
  notifyEarner,
  receiptAmount,
  receiptDate,
  sendMoneyReceipt,
  spaceReceiptTarget,
} from './receipt-email'
import { hasKitGiftReceipt, kitGiftReceipt } from './kit-gift-receipt'
import { buildSpaceUnsubscribeUrl } from '@/lib/unsubscribe-tokens'
import { siteSubdomainHost } from '@/lib/sites/host'
import { readWebsitePublished } from '@/lib/spaces/website'

const LOG = '[space-donation receipt]'

/** The `notifications.type` a Space owner's gift notice carries. */
export const DONATION_RECEIVED_NOTIFICATION_TYPE = 'space_donation_received'

/** A donor with no account is still a person who gave. */
const ANONYMOUS_DONOR = 'Someone'

/** The settled gift, as the webhook holds it. */
interface SettledDonation {
  strict?: boolean
  succeededAt?: string | null
  id: string
  spaceId: string
  askId: string | null
  donorProfileId: string | null
  amountCents: number
  /** Frequency's fee on the gift, off the row. Optional so an older caller still compiles; absent reads as 0. */
  platformFeeCents?: number | null
  currency: string | null
  message: string | null
  /** The address Stripe collected, the only way to reach a signed-out donor. */
  donorEmail?: string | null
}

/** What the fund is called, or a plain fallback. Best-effort. */
async function fundLabel(askId: string | null): Promise<string> {
  if (!askId) return 'the fund'
  try {
    const { data, error } = await createAdminClient()
      .from('space_donation_asks')
      .select('fund_label')
      .eq('id', askId)
      .maybeSingle()
    if (error) {
      console.warn(`${LOG} fund label unreadable`, { askId, error: error.message })
      return 'the fund'
    }
    return ((data as { fund_label?: string | null } | null)?.fund_label ?? '').trim() || 'the fund'
  } catch {
    return 'the fund'
  }
}

/** The Space's saved preferences, for its website theme (LIVE-4898). Best-effort: a miss sends the platform receipt. */
async function spacePreferences(spaceId: string): Promise<unknown> {
  try {
    const { data, error } = await createAdminClient().from('spaces').select('preferences').eq('id', spaceId).maybeSingle()
    if (error) {
      console.warn(`${LOG} space preferences unreadable; the platform receipt goes`, { spaceId, error: error.message })
      return undefined
    }
    return (data as { preferences?: unknown } | null)?.preferences
  } catch {
    return undefined
  }
}

/**
 * Tell the donor their gift went through, and tell the Space it arrived.
 *
 * The checkout reconciler requests strict mode to track failures without undoing settlement.
 */
export async function sendDonationReceipts(gift: SettledDonation): Promise<void> {
  try {
    const amount = receiptAmount(gift.amountCents, gift.currency)
    const space = await spaceReceiptTarget(gift.spaceId)
    if (!space) {
      console.error(`${LOG} space not found; nobody was told about a settled gift`, {
        donationId: gift.id,
        spaceId: gift.spaceId,
      })
      if (gift.strict) throw new Error('Missing receipt destination')
      return
    }
    const fund = await fundLabel(gift.askId)
    const when = receiptDate(gift.succeededAt ? new Date(gift.succeededAt) : undefined)
    const note = gift.message?.trim() || null
    const spaceUrl = `${appUrl()}/spaces/${space.slug}`

    // ── The donor's receipt ──────────────────────────────────────────────────────────────────
    // A missing donor address must not prevent a valid owner notice.
    // A Space whose website wears a theme with a letter builder sends it in that theme's receipt letter (LIVE-4898,
    // lib/billing/kit-gift-receipt.ts); every other Space sends the platform receipt below, unchanged.
    const greetingName = await displayNameFor(gift.donorProfileId)
    const preferences = await spacePreferences(gift.spaceId)
    const themed = hasKitGiftReceipt(preferences, space.slug)
      ? (to: string) => {
        const base = appUrl()
        const siteHost = readWebsitePublished(preferences) ? siteSubdomainHost(space.slug) : null
        return kitGiftReceipt({
          preferences, slug: space.slug, spaceName: space.name, fund, amount, date: when, note, greetingName,
          siteUrl: siteHost ? `https://${siteHost}` : spaceUrl,
          unsubscribeUrl: buildSpaceUnsubscribeUrl({ baseUrl: base, spaceId: gift.spaceId, email: to }),
        })
      }
      : null
    const donorQueued = await sendMoneyReceipt({
      dedupeKey: `space-donation:${gift.id}:donor`,
      to: gift.donorEmail ?? null,
      profileId: gift.donorProfileId,
      subject: `Your gift to ${space.name}`,
      content: {
        greetingName,
        lead: amount
          ? `Your ${amount} gift to ${fund} at ${space.name} went through.`
          : `Your gift to ${fund} at ${space.name} went through.`,
        lines: [
          { label: 'Fund', value: fund },
          { label: 'Space', value: space.name },
          { label: 'Amount', value: amount ?? '' },
          { label: 'Date', value: when },
          { label: 'Your note', value: note ?? '' },
        ],
        closing: [
          `The gift goes to ${space.name}. Keep this email as your record of it.`,
          'This is a gift, not a purchase, so nothing is being shipped and nothing renews.',
        ],
        actionLabel: `Go to ${space.name}`,
        actionUrl: spaceUrl,
      },
      logTag: LOG,
      context: { donationId: gift.id, side: 'donor' },
      themed,
    })

    // ── The Space's notice ───────────────────────────────────────────────────────────────────
    if (!space.ownerProfileId) {
      console.error(`${LOG} space has no owner; the gift notice was NOT sent`, {
        donationId: gift.id,
        spaceId: gift.spaceId,
      })
      if (gift.strict) throw new Error('Missing owner for donation notice')
      return
    }
    const donorName = (await displayNameFor(gift.donorProfileId)) ?? ANONYMOUS_DONOR
    await notifyEarner({
      strict: gift.strict,
      dedupeKey: `space-donation:${gift.id}:owner`,
      recipientProfileId: space.ownerProfileId,
      actorProfileId: gift.donorProfileId,
      type: DONATION_RECEIVED_NOTIFICATION_TYPE,
      referenceType: 'space',
      // notifications.reference_id is a uuid column: the slug failed the insert, and in strict mode
      // it failed the whole checkout webhook (LIVE-4850).
      referenceId: gift.spaceId,
      bellBody: amount ? `gave ${amount} to ${fund}` : `gave to ${fund}`,
      bellBodyNoActor: amount
        ? `${ANONYMOUS_DONOR} gave ${amount} to ${fund}`
        : `${ANONYMOUS_DONOR} gave to ${fund}`,
      subject: amount ? `${donorName} gave ${amount} to ${fund}` : `${donorName} gave to ${fund}`,
      content: {
        greetingName: await displayNameFor(space.ownerProfileId),
        lead: amount
          ? `${donorName} gave ${amount} to ${fund} at ${space.name}.`
          : `${donorName} gave to ${fund} at ${space.name}.`,
        lines: [
          { label: 'Fund', value: fund },
          { label: 'From', value: donorName },
          { label: 'Amount', value: amount ?? '' },
          { label: 'Date', value: when },
          { label: 'Their note', value: note ?? '' },
          // WHICH RULE APPLIED (ADR-1978 item 7): a fee here is the one-time finder's fee on a donor
          // Frequency introduced. A zero prints no row: the donor is the Space's own.
          {
            label: 'Finder’s fee, once (Frequency introduced this donor)',
            value: (gift.platformFeeCents ?? 0) > 0 ? (receiptAmount(gift.platformFeeCents ?? 0, gift.currency) ?? '') : '',
          },
        ],
        closing: [
          'The gift goes to your payout account on your usual payout schedule, after card processing.',
          'Nothing is owed in return. A gift buys nothing, so there is no order to fill.',
        ],
        actionLabel: `Go to ${space.name}`,
        actionUrl: spaceUrl,
      },
      logTag: LOG,
      context: { donationId: gift.id, side: 'space' },
    })
    if (gift.strict && !donorQueued) throw new Error('Donor receipt was not queued')
  } catch (err) {
    if (gift.strict) throw err
    console.error(`${LOG} donation receipts failed`, { donationId: gift.id, err })
  }
}
