import type { ReactNode } from 'react'
import { ExternalLink, Info } from 'lucide-react'
import { buttonClasses } from '@/components/ui/button'

// LISTED BY FREQUENCY, NOT THE ORGANIZER (LIVE-3252, owner 2026-12-08). An event Frequency put up for
// someone who has not said yes runs NOTHING here: no RSVP, no guest form, no ticket, no confirmation
// email that could read as a reserved spot. Before this, an imported paid Eventbrite event showed a free
// RSVP and never linked to the real ticket page. Now its join box says who listed it and sends people to
// the organizer's own page. Once the organizer claims it (or says yes), the page's normal join box returns.

export function ListedForOrganizer({
  organizerName,
  sourceName,
  sourceUrl,
  privateDraft = false,
  flat = false,
  remind = null,
}: {
  organizerName: string | null
  sourceName: string | null
  sourceUrl: string | null
  /** LIVE-3263: a private claim draft only its organizer can open. Nobody else sees this box. */
  privateDraft?: boolean
  /** LIVE-3500: drawn inside a box that already has its own border (the share page's #rsvp card). */
  flat?: boolean
  /** LIVE-3546: the free "Remind me" step under the organizer link (owner card 2026-12-11). Not a seat. */
  remind?: ReactNode
}) {
  const who = organizerName?.trim() || 'The organizer'
  const where = sourceName?.trim() || 'their page'
  return (
    <div className={flat ? 'space-y-3' : 'space-y-3 rounded-card border border-border bg-surface p-4'}>
      <p className="flex items-center gap-2 text-body-sm font-bold text-text">
        <Info className="h-4 w-4 text-primary" aria-hidden />{' '}
        {privateDraft ? 'A private draft, not a listing' : 'Listed by Frequency, not the organizer'}
      </p>
      <p className="text-body-sm text-muted">
        {privateDraft
          ? `Only you can see this, through your link. Nothing here is public, and nobody can RSVP or buy a ticket. Until you publish it, everything still happens on ${where}.`
          : `${who} doesn't run this event on Frequency. We listed it so people nearby can find it. Tickets, RSVPs and any changes happen on ${where}.`}
      </p>
      {sourceUrl ? (
        <a
          href={sourceUrl}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className={buttonClasses('primary', 'md', 'w-full')}
        >
          <ExternalLink className="h-4 w-4" aria-hidden /> {sourceName?.trim() ? `Go to ${sourceName.trim()}` : 'Go to the event page'}
        </a>
      ) : null}
      {privateDraft ? null : remind}
    </div>
  )
}
