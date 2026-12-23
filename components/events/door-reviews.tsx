'use client'

// OFFLINE SCANS A MANAGER SETTLES. Each one was taken with no connection and could not admit anyone by
// itself. Letting someone in here runs the same admission as the door, so a cancelled ticket stays refused.

import { useState, useTransition } from 'react'
import { ScanLine } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import type { DoorReview } from '@/lib/events/ticket-pass-store'
import { settleDoorReview } from '@/app/(main)/scan/door/[slug]/actions'

const WHY: Record<string, string> = {
  shift_revoked: 'Their door access ended before this scan was sent.',
  shift_expired: 'Scanned after their door shift ended.',
  owes: 'Registered, with no payment on file.',
  not_valid: 'This ticket was cancelled or refunded.',
  pending: 'Not approved yet.',
  waitlist: 'On the waitlist.',
  event_cancelled: 'This event was cancelled.',
  admission_reversed: 'Their check-in was undone after this scan.',
  ticket_transferred: 'The ticket moved to someone else after this scan.',
}
const NO_ENTRY = new Set(['not_valid', 'pending', 'waitlist', 'event_cancelled'])

const SETTLED = { admitted: 'Checked in.', duplicate: 'Already checked in.', dismissed: 'Dismissed.', already: 'Someone already settled this one.' }

function when(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}

export function DoorReviews({ eventId, slug, reviews, guestList = true }: {
  eventId: string
  slug: string
  reviews: DoorReview[] | null
  /** False for someone who cannot open the Manage page (an accepted cohost): no link that answers not found. */
  guestList?: boolean
}) {
  const [settled, setSettled] = useState<Record<string, string>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [pending, start] = useTransition()

  function settle(id: string, admit: boolean) {
    start(async () => {
      setErrors((e) => ({ ...e, [id]: '' }))
      try {
        const r = await settleDoorReview(eventId, slug, id, admit)
        if (r.ok) setSettled((s) => ({ ...s, [id]: SETTLED[r.outcome] }))
        else setErrors((e) => ({ ...e, [id]: r.error === 'refused' ? 'That ticket cannot be checked in. Dismiss it or check the guest list.' : r.error === 'forbidden' ? 'Only the host, cohosts and the Events team can do this.' : 'That did not save. Try again.' }))
      } catch {
        setErrors((e) => ({ ...e, [id]: 'That did not save. Try again.' }))
      }
    })
  }

  return (
    <div className="space-y-4">
      {reviews === null ? (
        <p role="alert" className="text-body-sm text-danger">The scans could not be loaded. Refresh to try again.</p>
      ) : reviews.length === 0 ? (
        <EmptyState icon={ScanLine} title="Nothing to review." description="Offline scans that need a decision from you show here." />
      ) : (
        <ul className="divide-y divide-border rounded-card border border-border bg-surface">
          {reviews.map((r) => (
            <li key={r.id} className="space-y-2 px-4 py-3">
              <div>
                <p className="text-body-sm font-semibold text-text">{r.holderName}</p>
                <p className="text-meta text-muted" suppressHydrationWarning>
                  Scanned by {r.scannedBy}, {when(r.scannedAt)}
                </p>
                <p className="text-body-sm text-text">{WHY[r.reason] ?? 'This scan needs a decision.'}</p>
              </div>
              {settled[r.id] ? (
                <p role="status" className="text-body-sm font-semibold text-text">{settled[r.id]}</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {!NO_ENTRY.has(r.reason) && (
                    <Button size="sm" disabled={pending} onClick={() => settle(r.id, true)} aria-label={`Check in ${r.holderName}`}>
                      {r.reason === 'owes' ? 'Paid, check in' : 'Check in'}
                    </Button>
                  )}
                  <Button size="sm" variant="secondary" disabled={pending} onClick={() => settle(r.id, false)} aria-label={`Dismiss the scan for ${r.holderName}`}>
                    Dismiss
                  </Button>
                </div>
              )}
              {errors[r.id] && <p role="alert" className="text-body-sm text-danger">{errors[r.id]}</p>}
            </li>
          ))}
        </ul>
      )}
      <p className="flex gap-4 text-body-sm">
        <a className="underline" href={`/scan/door/${encodeURIComponent(slug)}`}>Back to scanning</a>
        {guestList
          ? <a className="underline" href={`/events/${encodeURIComponent(slug)}/manage?section=guests`}>Guest list</a>
          : <a className="underline" href={`/events/${encodeURIComponent(slug)}`}>Back to the event</a>}
      </p>
    </div>
  )
}
