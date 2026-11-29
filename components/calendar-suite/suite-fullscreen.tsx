'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Maximize2, Minimize2 } from 'lucide-react'
import { Button } from '@/components/ui/button'

// FULLSCREEN (owner 2026-11-29: "Fullscreen Popup (admin view on space page) - Display the same view as
// the fullscreen", "Console Calendar view - Max viewing / edits").
//
// One wrapper around the ONE team calendar suite, used by the console and by the Admin view of the
// Space's Calendar tab. Fullscreen lifts the very same suite (same state, same selection, same edits)
// into a layer over the whole window; it never mounts a second calendar. Escape or the button brings it
// back, unless something inside the suite (a sheet, the command bar) already took that Escape.

export function SuiteFullscreen({
  toolbar = null,
  label,
  children,
}: {
  /** Controls drawn on the left of the bar above the calendar (the Space tab's Admin / Public switch). */
  toolbar?: ReactNode
  /** What the fullscreen layer is called to a screen reader, e.g. "Royal Temple calendar". */
  label: string
  children: ReactNode
}) {
  const [full, setFull] = useState(false)
  const buttonRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    if (!full) return
    const { overflow } = document.body.style
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      setFull(false)
    }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = overflow
      window.removeEventListener('keydown', onKey)
    }
  }, [full])

  // Focus follows the button across the swap, so a keyboard user is never dropped at the top of the page.
  // Not on first paint: opening the page must not move focus.
  const swapped = useRef(false)
  useEffect(() => {
    if (!swapped.current) {
      swapped.current = true
      return
    }
    buttonRef.current?.focus({ preventScroll: true })
  }, [full])

  return (
    <div
      data-suite-fullscreen={full ? 'on' : 'off'}
      role={full ? 'dialog' : undefined}
      aria-modal={full ? true : undefined}
      aria-label={full ? label : undefined}
      className={full ? 'fixed inset-0 z-50 flex flex-col gap-3 overflow-auto bg-canvas p-3 sm:p-4' : 'space-y-3'}
    >
      <div data-suite-fullscreen-bar className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">{toolbar}</div>
        <Button
          ref={buttonRef}
          type="button"
          size="sm"
          variant="secondary"
          onClick={() => setFull((f) => !f)}
          aria-pressed={full}
          data-suite-fullscreen-toggle
        >
          {full ? <Minimize2 className="h-4 w-4" aria-hidden /> : <Maximize2 className="h-4 w-4" aria-hidden />}
          {full ? 'Exit fullscreen' : 'Fullscreen'}
        </Button>
      </div>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  )
}
