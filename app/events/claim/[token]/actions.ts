'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { getMyProfileId } from '@/lib/auth'
import { answerListing, claimEvent } from '@/lib/events/event-drafts'
import { utmFrom, withUtm, type UtmCarry } from '@/lib/attribution/utm-carry'
import { headers } from 'next/headers'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { rateLimitOk } from '@/lib/rate-limit'
import { finishSignIn } from '@/lib/auth/finish-sign-in'
import { claimRecipientEmail } from '@/lib/events/claim-recipient'
import { sendEventClaimedReceiptEmail } from '@/lib/email'
import { SITE_URL } from '@/lib/site'

/** The organizer claims a posted event with its one-time token: they become the
 *  host and land on the event page with a success note. All checks (token
 *  validity, unclaimed, not removed) run inside the engine's claimEvent. The visitor's
 *  utm_* tags (LIVE-3181) ride the success redirect; they are re-picked here because a
 *  server action argument is untrusted. */
export async function claimEventAction(token: string, utmIn?: UtmCarry): Promise<{ error: string }> {
  const utm = utmFrom(utmIn ?? null)
  const profileId = await getMyProfileId()
  if (!profileId) return { error: 'Please sign in to claim this event.' }

  const res = await claimEvent(profileId, token)
  if (!res) return { error: 'This event could not be claimed. The link may already have been used.' }
  // ANALYTICS-CLEANUP (12-09): a claim is a real host conversion, so GA4 counts it as key event event_claimed.
  await (async () => {
    const [{ track }, { readGaIdentity }] = await Promise.all([import('@/lib/analytics/track'), import('@/lib/analytics/ga-client-id')])
    await track('event.claimed', {}, profileId, { idempotencyKey: `event.claimed:${res.slug}`, gaIdentity: await readGaIdentity().catch(() => null) })
  })().catch(() => false)

  revalidatePath(`/events/${res.slug}`)
  revalidatePath('/events')
  redirect(withUtm(`/events/${res.slug}?claimed=1`, utm))
}

// authz-ok: public by design. The one-time claim token from the organizer's own email is the bearer, exactly
// as for the claim link; answerListing checks it against an unclaimed, unremoved, published row.
/** ASK BEFORE LISTING (LIVE-3252): the organizer answers the preview from our link, no account needed.
 *  "yes" makes it public; "no" takes it down at once. Both land back on a page that says what happened. */
export async function answerListingAction(token: string, answer: 'yes' | 'no'): Promise<{ error: string }> {
  if (answer !== 'yes' && answer !== 'no') return { error: 'Something went wrong. Please try again.' }
  const res = await answerListing(token, answer)
  if (!res) return { error: 'This link has already been used, or the listing is gone.' }
  revalidatePath(`/events/${res.slug}`)
  revalidatePath('/events')
  if (answer === 'no') redirect(`/events/claim/${encodeURIComponent(token)}`)
  redirect(`/events/${res.slug}?listed=1`)
}

// ── ONE-TAP CLAIM (LIVE-3501, owner card 2026-12-11 "Yes, one tap claim") ──────────────────────────────
//
// A signed-out organizer on the link we mailed them taps Claim and is done: no sign-up form, no second email.
// The link is the proof, exactly as a sign-in link is, but only for the address we actually mailed THIS token
// to (lib/events/claim-recipient.ts: the listing's own contact, or a founder outreach send of it in the last
// 90 days). We sign them in as that address (creating the account the first time), run the same steps every
// sign-in runs (finishSignIn), claim, and mail that address a receipt with "Wasn't you? Reply". Any other case
// (no mailed address, a sign-in that fails) answers { fallback: true } and the button takes the old sign-up
// door, which still finishes the claim on return (LIVE-3237).
//
// authz-ok: public by design. The one-time claim token is the bearer, and it only signs in the address it was
// mailed to. Throttled per IP; the claim engine re-checks the token, unclaimed and not removed.
export async function claimByLinkAction(
  token: string,
  utmIn?: UtmCarry,
): Promise<{ error: string } | { fallback: true }> {
  const utm = utmFrom(utmIn ?? null)
  if (await getMyProfileId()) return claimEventAction(token, utm)

  const h = await headers()
  const ip = h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip') || 'unknown'
  if (!(await rateLimitOk('claim:one-tap-ip', ip, 10, '10 m', { whenUnconfigured: 'allow' }))) {
    return { error: 'Too many tries. Please wait a few minutes and try again.' }
  }

  const email = await claimRecipientEmail(token)
  if (!email) return { fallback: true }

  const admin = createAdminClient()
  const mint = () => admin.auth.admin.generateLink({ type: 'magiclink', email })
  let { data: link } = await mint()
  if (!link?.properties?.hashed_token) {
    // First time we see this address: make the account (confirmed, since the link proved the inbox), then mint.
    await admin.auth.admin.createUser({ email, email_confirm: true }).catch(() => null)
    ;({ data: link } = await mint())
  }
  const tokenHash = link?.properties?.hashed_token
  if (!tokenHash) return { fallback: true }

  const supabase = await createClient()
  const { data: verified, error: verifyErr } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: 'email' })
  const authUserId = verified?.user?.id
  if (verifyErr || !authUserId) return { fallback: true }
  await finishSignIn(supabase, null).catch(() => null)

  const { data: profile } = await admin.from('profiles').select('id').eq('auth_user_id', authUserId).maybeSingle()
  const profileId = (profile as { id: string } | null)?.id
  if (!profileId) return { error: 'You are signed in, but the claim did not go through. Tap Claim once more.' }

  const res = await claimEvent(profileId, token)
  if (!res) return { error: 'This event could not be claimed. The link may already have been used.' }
  await (async () => {
    const [{ track }, { readGaIdentity }] = await Promise.all([import('@/lib/analytics/track'), import('@/lib/analytics/ga-client-id')])
    await track('event.claimed', {}, profileId, { idempotencyKey: `event.claimed:${res.slug}`, gaIdentity: await readGaIdentity().catch(() => null) })
  })().catch(() => false)
  const { data: ev } = await admin.from('events').select('title').eq('slug', res.slug).maybeSingle()
  await sendEventClaimedReceiptEmail({
    to: email,
    eventTitle: (ev as { title: string } | null)?.title ?? 'your event',
    eventUrl: `${SITE_URL}/events/${res.slug}`,
  }).catch(() => null)

  revalidatePath(`/events/${res.slug}`)
  revalidatePath('/events')
  redirect(withUtm(`/events/${res.slug}?claimed=1`, utm))
}
