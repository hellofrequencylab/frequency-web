'use client'

import { useState, type ReactNode } from 'react'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { CalendarSuite, type CalendarSuiteProps } from './calendar-suite'
import { SuiteFullscreen } from './suite-fullscreen'
import { CalendarAudienceSwitchProvider } from './audience-switch'

// THE SPACE CALENDAR TAB, FOR ITS ADMINS (owner 2026-11-29: "Public / Admin View on space. Admin can view
// all events / hide them to see what it looks like to the public", "The Admin / Public view should not
// change pages, just views on that page"). The switch reads Team view / Public view, the same words as the
// console's (SCAN-1398, owner ruling 2026-11-29 on the four places plan, ADR-1994).
//
// One switch, on the page, with no navigation: "Team view" draws the team calendar suite (the one the
// console draws, from lib/calendar/team-suite.ts) inside Fullscreen; "Public view" draws exactly the
// calendar a visitor gets. Both are handed in already loaded, so flipping is instant. The address follows
// along (`?as=public`) with history.replaceState, so a reload or a shared link opens on the same view.
// The page's one-line summary of what is coming up is about the public calendar, so the public calendar
// itself carries it (CalendarWorkspace's `summary`), never above a full team calendar.

export type SpaceCalendarView = 'team' | 'public'

const VIEWS = [
  { value: 'team', label: 'Team view' },
  { value: 'public', label: 'Public view' },
] as const

export function SpaceCalendarViews({
  suite,
  team,
  publicView,
  initial,
  label,
}: {
  /** The team calendar's props. */
  suite: CalendarSuiteProps
  /** The team calendar already drawn, on the console (its page draws it with its own Fullscreen); else
   *  it is drawn here from `suite`, on the Space's Calendar tab. */
  team?: ReactNode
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

  // ONE SWITCH, IN THE SAME PLACE ON BOTH VIEWS (owner 2026-11-30): on Team view it sits in the suite's
  // own header row (through the context), on Public view at the head of the public calendar, and either
  // way flipping never leaves the page, so a console link stays in the console.
  if (view === 'public') {
    return (
      <CalendarAudienceSwitchProvider control={toggle}>
        <div data-calendar-public-preview className="space-y-4">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            {toggle}
            <p className="text-body-sm text-muted">This is what the public sees.</p>
          </div>
          {publicView}
        </div>
      </CalendarAudienceSwitchProvider>
    )
  }

  return (
    <CalendarAudienceSwitchProvider control={toggle}>
      <div data-calendar-team-view>
        {team ?? (
          <SuiteFullscreen label={label}>
            <CalendarSuite {...suite} home="tab" />
          </SuiteFullscreen>
        )}
      </div>
    </CalendarAudienceSwitchProvider>
  )
}
