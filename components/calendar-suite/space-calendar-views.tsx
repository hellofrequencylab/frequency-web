'use client'

import { useState, type ReactNode } from 'react'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { CalendarSuite, type CalendarSuiteProps } from './calendar-suite'
import { SuiteFullscreen } from './suite-fullscreen'

// THE SPACE CALENDAR TAB, FOR ITS ADMINS (owner 2026-11-29: "Public / Admin View on space. Admin can view
// all events / hide them to see what it looks like to the public", "The Admin / Public view should not
// change pages, just views on that page").
//
// One switch, on the page, with no navigation: "Admin view" draws the team calendar suite (the one the
// console draws, from lib/calendar/team-suite.ts) inside Fullscreen; "Public view" draws exactly the
// calendar a visitor gets. Both are handed in already loaded, so flipping is instant. The address follows
// along (`?as=public`) with history.replaceState, so a reload or a shared link opens on the same view.

export type SpaceCalendarView = 'admin' | 'public'

const VIEWS = [
  { value: 'admin', label: 'Admin view' },
  { value: 'public', label: 'Public view' },
] as const

export function SpaceCalendarViews({
  suite,
  publicView,
  initial,
  label,
}: {
  suite: CalendarSuiteProps
  publicView: ReactNode
  initial: SpaceCalendarView
  /** The fullscreen layer's name for a screen reader, e.g. "Royal Temple calendar". */
  label: string
}) {
  const [view, setView] = useState<SpaceCalendarView>(initial)

  const choose = (next: SpaceCalendarView) => {
    setView(next)
    try {
      const url = new URL(window.location.href)
      if (next === 'public') url.searchParams.set('as', 'public')
      else url.searchParams.delete('as')
      window.history.replaceState(window.history.state, '', url)
    } catch {
      // The view still switches; only the address stays as it was.
    }
  }

  const toggle = (
    <SegmentedControl<SpaceCalendarView> label="Calendar view" value={view} onChange={choose} segments={VIEWS} />
  )

  if (view === 'public') {
    return (
      <div data-calendar-public-preview>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          {toggle}
          <p className="text-body-sm text-muted">This is what the public sees.</p>
        </div>
        {publicView}
      </div>
    )
  }

  return (
    <div data-calendar-admin-view>
      <SuiteFullscreen toolbar={toggle} label={label}>
        <CalendarSuite {...suite} home="tab" />
      </SuiteFullscreen>
    </div>
  )
}
