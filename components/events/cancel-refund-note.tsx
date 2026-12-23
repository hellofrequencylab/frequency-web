'use client'

import { useEffect, useState } from 'react'
import { getCancelRefundCount, type EventDeleteScope } from '@/app/(main)/events/admin-actions'

/** What cancelling costs, said before it is confirmed (LIVE-4623). PURE. `count` null means it could not be counted. */
export function cancelRefundSentence(count: number | null): string {
  if (count === null) return 'We could not count the paid tickets. Every one of them will be refunded in full.'
  if (count === 0) return 'There are no paid tickets to refund.'
  return `${count} paid ${count === 1 ? 'ticket' : 'tickets'} will be refunded in full. Refunds cannot be stopped once they start.`
}

/** The warning beside Reinstate: it brings the event back, not the money. */
export const REINSTATE_NOTE =
  'Refunds already queued still go out, so anyone refunded needs a new ticket. Everyone who was told it was cancelled is told it is back on.'

/** The refund line for a cancel confirm. Mount it only while the confirm is open: it counts on mount. */
export function CancelRefundNote({ eventId, scope = 'thisDate' }: { eventId: string; scope?: EventDeleteScope }) {
  const [count, setCount] = useState<number | null | undefined>(undefined)
  useEffect(() => {
    let active = true
    getCancelRefundCount(eventId, scope)
      .catch(() => null)
      .then((n) => {
        if (active) setCount(n)
      })
    return () => {
      active = false
    }
  }, [eventId, scope])
  return (
    <span role="status" className="mt-2 block font-medium text-text">
      {count === undefined ? 'Counting paid tickets…' : cancelRefundSentence(count)}
    </span>
  )
}
