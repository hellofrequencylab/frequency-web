'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Undo2, UserX } from 'lucide-react'
import { isError } from '@/lib/action-result'
import { markBookingNoShow, undoBookingNoShow } from '@/lib/spaces/booking-actions'
import { Button } from '@/components/ui/button'

// MARK A NO-SHOW, OR TAKE THE MARK BACK (client, BOOK-012, LIVE-4803). Space admins only; the server is the
// gate. The mark lands on the person's Space timeline, so a confirm step guards a slip, and each step says
// that no money moves.

export function BookingNoShowButton({ bookingId, marked = false }: { bookingId: string; marked?: boolean }) {
  const router = useRouter()
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()

  function save() {
    setError(null)
    start(async () => {
      const result = marked ? await undoBookingNoShow(bookingId) : await markBookingNoShow(bookingId)
      if (isError(result)) {
        setError(result.error)
        setConfirming(false)
        return
      }
      setConfirming(false)
      router.refresh()
    })
  }

  if (confirming) {
    return (
      <span className="flex shrink-0 flex-wrap items-center justify-end gap-2">
        <span className="max-w-64 text-meta text-muted">
          {marked
            ? 'This takes the mark off their record. It does not charge or refund anything, and an email already sent stays sent.'
            : 'This notes it on their record. It does not charge them.'}
        </span>
        <Button
          type="button"
          onClick={save}
          disabled={pending}
          variant="secondary" size="xs"
        >
          {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : null}
          {marked ? 'Undo the no-show' : 'Yes, they missed it'}
        </Button>
        <button
          type="button"
          onClick={() => setConfirming(false)}
          disabled={pending}
          className="text-meta font-semibold text-muted transition-colors hover:text-text"
        >
          Back
        </button>
      </span>
    )
  }

  return (
    <span className="flex shrink-0 flex-col items-end gap-1">
      <span className="flex items-center gap-2">
        {marked && <span className="text-meta font-semibold text-muted">No-show</span>}
        <Button
          type="button"
          onClick={() => setConfirming(true)}
          variant="secondary" size="xs"
        >
          {marked ? <Undo2 className="h-3.5 w-3.5" aria-hidden /> : <UserX className="h-3.5 w-3.5" aria-hidden />}
          {marked ? 'Undo' : 'No-show'}
        </Button>
      </span>
      {error && <span className="text-2xs font-medium text-danger">{error}</span>}
    </span>
  )
}
