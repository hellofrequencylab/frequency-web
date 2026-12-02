'use client'

import { useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'

// THE LINE UNDER THE CALENDAR (SCAN-1397, ADR-1994 "four places"; SCAN-1456). The team calendar page
// holds a calendar. To-dos live on Today and projects at the Projects place, so neither has a door
// here. What is left is one line that shows only while it has something to say: Shared with you, while
// another Space waits on an answer. Manage events is a quiet door: it has no button here, and opens in
// the same side drawer from the calendar's settings (`?desk=events`).

export type CalendarDoorKey = 'shared' | 'events'

export interface CalendarDoor {
  key: CalendarDoorKey
  label: string
  count: number
  /** What the drawer holds, built by the page so its panels stay server-fed. Mounted only while open. */
  body?: ReactNode
  /** A door with no button on the line: it opens from a link elsewhere (Manage events, from settings). */
  quiet?: boolean
}

export function CalendarDoors({ doors, initial = null }: { doors: readonly CalendarDoor[]; initial?: CalendarDoorKey | null }) {
  const [open, setOpen] = useState<CalendarDoorKey | null>(() => (doors.some((d) => d.key === initial) ? initial : null))
  if (!doors.length) return null
  const door = doors.find((d) => d.key === open) ?? null
  const shown = doors.filter((d) => !d.quiet)

  return (
    <>
      {shown.length ? (
        // Anchored as one bar under the calendar, not loose buttons on the page (owner 2026-12-01).
        <nav
          aria-label="More for this calendar"
          className="flex flex-wrap items-center gap-x-1 gap-y-2 rounded-card border border-border bg-surface px-3 py-2"
          data-calendar-doors
        >
          {shown.map((d) => (
            <Button key={d.key} type="button" variant="ghost" size="sm" aria-haspopup="dialog" onClick={() => setOpen(d.key)}>
              {d.label}
              {d.count ? <span className="ml-1.5 text-meta font-normal text-subtle tabular-nums">{d.count}</span> : null}
            </Button>
          ))}
        </nav>
      ) : null}
      <Dialog
        open={!!door}
        onClose={() => setOpen(null)}
        align="drawer"
        ariaLabelledBy="calendar-drawer-title"
        className="flex max-w-lg flex-col bg-surface shadow-pop"
      >
        {door ? (
          <>
            <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
              <h2 id="calendar-drawer-title" className="text-lead font-bold text-text">
                {door.label}
              </h2>
              <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(null)}>
                Close
              </Button>
            </div>
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-5">{door.body}</div>
          </>
        ) : null}
      </Dialog>
    </>
  )
}
