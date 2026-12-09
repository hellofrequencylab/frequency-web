import { notFound, redirect } from 'next/navigation'
import { createAdminClient } from '@/lib/supabase/admin'
import { getMyProfileId } from '@/lib/auth'
import { utmFrom, withUtm } from '@/lib/attribution/utm-carry'
import { readListingConsent } from '@/lib/events/listing-consent'
import { isLivePrivateDraft, readPrivateDraft } from '@/lib/events/private-draft'
import { FocusTemplate } from '@/components/templates'

export const dynamic = 'force-dynamic'

// The claim landing an organizer reaches from the outreach message. It no longer
// renders its own card: it resolves the one-time token and sends the visitor to the
// REAL public event listing with a `?claim=` flag, where a prominent "Claim This
// Event" banner offers the ownership transfer. Kept PUBLIC (outside the (main) shell,
// like /join/[token]) so a signed-out organizer can resolve the link; the event page
// itself renders anon viewers in public chrome. 404 when the token is unknown, already
// used, or the event was removed, so a guessed token learns nothing.
//
// LIVE-3181: the outreach link's utm_* tags ride every redirect below. The proxy's first-touch capture
// only sees the landing URL, so a redirect that dropped them made every claim read as direct.
export default async function ClaimEventPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const [{ token }, sp] = await Promise.all([params, searchParams])
  const utm = utmFrom(sp)
  if (!token || token.length < 8) notFound()

  const admin = createAdminClient()
  const { data } = await admin
    .from('events')
    .select('slug, host_id, claimed_at, removed_at, details, visibility')
    .eq('claim_token', token)
    .eq('status', 'published')
    .maybeSingle()

  const ev = data as {
    slug: string | null
    host_id: string | null
    claimed_at: string | null
    removed_at: string | null
    details: unknown
    visibility: string | null
  } | null

  // LIVE-3252: the organizer took the listing down from this link. Say so plainly, every time they come back,
  // instead of a 404 that reads as if it never happened.
  if (ev?.removed_at && readListingConsent(ev.details)?.state === 'declined') {
    if (readPrivateDraft(ev.details))
      return (
        <FocusTemplate
          title="It's deleted"
          description="Your private draft is gone. It was never public, and we won't make another one. If you ever want your event on Frequency, just reply to the note and we'll set it up with you."
          width="narrow"
          divider={false}
        >
          {null}
        </FocusTemplate>
      )
    return (
      <FocusTemplate
        title="It's down"
        description="We took the listing off Frequency, and it won't go back up. Sorry for not asking first. If you ever want it there, just reply to the note and we'll set it up with you."
        width="narrow"
        divider={false}
      >
        {null}
      </FocusTemplate>
    )
  }

  if (!ev || ev.removed_at || !ev.slug) notFound()
  // LIVE-3263: an unclaimed private draft past its 30 days is gone, even before the nightly delete runs.
  if (!ev.host_id && !ev.claimed_at && readPrivateDraft(ev.details) && !isLivePrivateDraft(ev.details, ev.visibility)) notFound()

  // Already claimed: send the host who re-opens their used link straight to their event
  // (they asked why a second click 404s), and reveal nothing to anyone else.
  if (ev.host_id || ev.claimed_at) {
    const myProfileId = await getMyProfileId()
    if (myProfileId && ev.host_id === myProfileId) redirect(withUtm(`/events/${ev.slug}`, utm))
    notFound()
  }

  // Unclaimed → the real public listing, which carries the "Claim This Event" banner.
  redirect(withUtm(`/events/${ev.slug}?claim=${encodeURIComponent(token)}`, utm))
}
