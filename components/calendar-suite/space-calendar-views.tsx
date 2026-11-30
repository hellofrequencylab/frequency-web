'use client'

import { useState, type ReactNode } from 'react'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { CalendarSuite, type CalendarSuiteProps } from './calendar-suite'
import { SuiteFullscreen } from './suite-fullscreen'

// THE SPACE CALENDAR TAB, FOR ITS ADMINS (owner 2026-11-29: "Public / Admin View on space. Admin can view
// all events / hide them to see what it looks like to the public", "The Admin / Public view should not
// change pages, just views on that page"). The switch reads Team view / Public view, the same words as the
// console's (SCAN-1398, owner ruling 2026-11-29 on the four places plan, ADR-1994).
//
// One switch, on the page, with no navigation: "Team view" draws the team calendar suite (the one the
// console draws, from lib/calendar/team-suite.ts) inside Fullscreen; "Public view" draws exactly the
// calendar a visitor gets. Both are handed in already loaded, so flipping is instant. The address follows
// along (`?as=public`) with history.replaceState, so a reload or a shared link opens on the same view.
// The page's one-line summary of what is coming up ("Nothing is scheduled at ...") is about the public
// calendar, so it shows on the Public view only, never above a full team calendar.

export type SpaceCalendarView = 'team' | 'public'

const VIEWS = [
  { value: 'team', label: 'Team view' },
  { value: 'public', label: 'Public view' },
] as const

export function SpaceCalendarViews({
  suite,
  publicView,
  publicSummary = null,
  initial,
  label,
}: {
  suite: CalendarSuiteProps
  publicView: ReactNode
  /** The page's summary line of upcoming public events, drawn above the Public view only. */
  publicSummary?: ReactNode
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
        {publicSummary}
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          {toggle}
          <p className="text-body-sm text-muted">This is what the public sees.</p>
        </div>
        {publicView}
      </div>
    )
  }

  return (
    <div data-calendar-team-view>
      <SuiteFullscreen toolbar={toggle} label={label}>
        <CalendarSuite {...suite} home="tab" />
      </SuiteFullscreen>
    </div>
  )
}
