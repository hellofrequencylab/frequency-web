import Link from 'next/link'
import { ExternalLink, Info } from 'lucide-react'

// "NOT CLAIMED BY THE ORGANIZER YET" (LIVE-3500, owner 2026-12-11). A notice, not a redesign, for a listing
// Frequency put up that its organizer has not claimed. It says plainly who runs it, that details can change,
// and where to check, and gives the organizer one door to claim it.
//
// ONE QUIET LINE UNDER THE DATE AND RSVP (LIVE-3530, owner card 2026-12-11 "Move it below RSVP, one line").
// 29 of the next 30 public events were unclaimed, so a boxed notice above the title became the first thing
// nearly every visitor read, and its first link sent them off site. The page now leads with the title,
// the date and the RSVP; this line follows them. Server component, no state: the claim door is a link to
// the page's own claim box.

export function UnclaimedListingNotice({
  organizerName,
  sourceName,
  sourceUrl,
  claimHref,
}: {
  organizerName: string | null
  sourceName: string | null
  sourceUrl: string | null
  /** Where "Claim it" goes. Null hides the organizer door (nothing to claim, or the viewer manages it). */
  claimHref: string | null
}) {
  const who = organizerName?.trim() || 'the organizer'
  return (
    <p className="text-body-sm text-muted" role="note" data-unclaimed-notice>
      <Info className="mr-1 inline h-3.5 w-3.5 align-[-2px] text-muted" aria-hidden />
      The organizer hasn&rsquo;t claimed this listing yet, so check with {who} for the latest details.
      {sourceUrl ? (
        <>
          {' '}
          <a
            href={sourceUrl}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="inline-flex items-center gap-1 font-semibold text-primary-strong hover:underline"
          >
            {sourceName ? `See it on ${sourceName}` : 'See the original listing'}
            <ExternalLink className="h-3 w-3" aria-hidden />
          </a>
        </>
      ) : null}
      {claimHref ? (
        <>
          {' '}
          Are you the organizer?{' '}
          <Link href={claimHref} className="font-semibold text-primary-strong hover:underline">
            Claim this event
          </Link>
        </>
      ) : null}
    </p>
  )
}
