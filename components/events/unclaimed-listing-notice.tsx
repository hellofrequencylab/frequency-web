import Link from 'next/link'
import { ExternalLink, Info } from 'lucide-react'

// "NOT CLAIMED BY THE ORGANIZER YET" (LIVE-3500, owner 2026-12-11). A notice, not a redesign: it sits in the
// event page's existing notices slot (where "This event was cancelled" goes) on both the signed-out page and
// the member page, for a listing Frequency put up that its organizer has not claimed. It says plainly who
// runs it, that details can change, and where to check, and gives the organizer one door to claim it.
// Server component, no state: the claim door is a link to the page's own claim box.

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
    <div className="rounded-card border border-border bg-surface px-4 py-3" role="note" data-unclaimed-notice>
      <p className="flex items-center gap-2 text-body-sm font-bold text-text">
        <Info className="h-4 w-4 shrink-0 text-primary" aria-hidden /> The organizer hasn&rsquo;t claimed this listing yet
      </p>
      <p className="mt-1 text-body-sm text-muted">
        Frequency listed this so people nearby can find it. Times, prices and spots can change, so check with{' '}
        {organizerName?.trim() ? <span className="font-semibold text-text">{who}</span> : who} for the latest details
        before you go.
        {sourceUrl ? (
          <>
            {' '}
            <a href={sourceUrl} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 font-semibold text-primary-strong hover:underline">
              {sourceName ? `See it on ${sourceName}` : 'See the original listing'}
              <ExternalLink className="h-3.5 w-3.5" aria-hidden />
            </a>
          </>
        ) : null}
      </p>
      {claimHref ? (
        <p className="mt-2 text-body-sm text-text">
          Are you the organizer?{' '}
          <Link href={claimHref} className="font-semibold text-primary-strong hover:underline">
            Claim this event
          </Link>
        </p>
      ) : null}
    </div>
  )
}
