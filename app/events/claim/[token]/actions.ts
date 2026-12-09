'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { getMyProfileId } from '@/lib/auth'
import { answerListing, claimEvent } from '@/lib/events/event-drafts'
import { utmFrom, withUtm, type UtmCarry } from '@/lib/attribution/utm-carry'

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
