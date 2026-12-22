'use client'

// The submit button of the Fifth Seat page's two forms (LIVE-4600). It is the page's only reason to run code
// in the browser for a tap: while the form is on its way the button is disabled, so a second tap cannot send
// a second request, and it says so to a screen reader. The label does not change and nothing moves
// (docs/INTERACTION-STATES.md). With JavaScript off it is an ordinary submit button and the form still posts.

import type { ReactNode } from 'react'
import { useFormStatus } from 'react-dom'

export function SeatPendingButton({ className, children }: { className: string; children: ReactNode }) {
  const { pending } = useFormStatus()
  return (
    <button type="submit" className={className} disabled={pending} aria-busy={pending || undefined}>
      {children}
    </button>
  )
}
