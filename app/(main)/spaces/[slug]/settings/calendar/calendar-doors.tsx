'use client'

import Link from 'next/link'
import { useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'

// THE LINE UNDER THE CALENDAR (SCAN-1397, ADR-1994 "four places"). The team calendar page holds a
// calendar. The four-tab desk that sat under it (To-dos, Plans, Shared with you, Manage events) is gone:
// each of its jobs is one small door on this line, and the door opens its panel in a side drawer over
// the calendar, so the calendar keeps the page and nothing it held is lost.
//
// Plans is a plain link to the Plans place now (2026-12-01: its drawer stacked a second panel on an
// open Plan). To-dos stays a drawer until Today takes it.
// Shared with you and Manage events stay drawers here. A count on a door says what is inside, so a
// request waiting on an answer is never hidden.

export type CalendarDoorKey = 'todos' | 'plans' | 'shared' | 'events'

export interface CalendarDoor {
  key: CalendarDoorKey
  label: string
  count: number
  /** What the drawer holds, built by the page so its panels stay server-fed. Mounted only while open. */
  body?: ReactNode
  /** A door that is a plain link to its own place instead of a drawer (Plans, 2026-12-01). */
  href?: string
}

export function CalendarDoors({ doors, initial = null }: { doors: readonly CalendarDoor[]; initial?: CalendarDoorKey | null }) {
  const [open, setOpen] = useState<CalendarDoorKey | null>(() => (doors.some((d) => d.key === initial) ? initial : null))
  if (!doors.length) return null
  const door = doors.find((d) => d.key === open && !d.href) ?? null

  return (
    // Anchored as one bar under the calendar, not loose buttons on the page (owner 2026-12-01).
    <nav
      aria-label="More for this calendar"
      className="flex flex-wrap items-center gap-x-1 gap-y-2 rounded-card border border-border bg-surface px-3 py-2"
      data-calendar-doors
    >
      <span className="mr-2 text-meta font-semibold uppercase tracking-wide text-muted">Also here</span>
      {doors.map((d) => {
        const count = d.count ? <span className="ml-1.5 text-meta font-normal text-subtle tabular-nums">{d.count}</span> : null
        return d.href ? (
          <Button key={d.key} asChild variant="ghost" size="sm">
            <Link href={d.href}>
              {d.label}
              {count}
            </Link>
          </Button>
        ) : (
          <Button key={d.key} type="button" variant="ghost" size="sm" aria-haspopup="dialog" onClick={() => setOpen(d.key)}>
            {d.label}
            {count}
          </Button>
        )
      })}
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
    </nav>
  )
}
