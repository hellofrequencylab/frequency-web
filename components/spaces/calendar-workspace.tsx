'use client'

import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { LayoutDashboard } from 'lucide-react'
import { EventCalendar } from '@/components/events/event-calendar'
import {
  CalendarLayerChips,
  CalendarMonthTitle,
  CalendarPaging,
  MonthJumpPanel,
  countByMonthKey,
  monthCount,
} from '@/components/events/calendar-chrome'
import { addMonth, monthLabel } from '@/lib/events/calendar-grid'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { CalendarModeToggle } from '@/components/spaces/calendar-mode-toggle'
import { surfaceHasMonth, surfaceOf, viewForSurface, type CalendarSurface } from '@/lib/calendar/admin-views'
import { MEMBER_SURFACES } from '@/lib/calendar/member-calendar'
import { audienceHref } from '@/lib/calendar/audience'
import { useCalendarAudienceSwitch } from '@/components/calendar-suite/audience-switch'
import type { CalendarEvent } from '@/lib/calendar/item'
import type { CalendarLayerKey } from '@/lib/calendar/registry'
import type { AstroMarker as SkyMarker } from '@/lib/calendar/astro-markers'

// THE PUBLIC CALENDAR (SCAN-1344, owner ruling 2026-11-25: "Public only, link to team"; reworked owner
// 2026-11-30: "The public calendar view needs a full rework").
//
// /spaces/<slug>/calendar is the calendar a guest sees, the same for everyone, and the console's Public view
// draws this very component. A visitor comes to answer two questions, "what is next?" and "what is on in
// this month?", so the page answers them side by side and says each once:
//
//   · UP NEXT, the list of what is coming whatever month it falls in. Beside the month on a wide screen,
//     above it on a phone, so the answer is the first thing read either way. It carries the summary a
//     crawler reads (CalendarSeo); the list says the same thing to the eye, so the sentence is for
//     screen readers and machines only while the list is showing.
//   · THE MONTH, one month at a time under ONE row of controls: the month (its jump panel), paging,
//     Month or Agenda, the member's filter, Subscribe. No card around the controls, no "What's happening"
//     heading over "Up next", and no month name drawn twice. A month with nothing in it says so and offers
//     the next gathering's month, rather than showing a blank grid that reads as broken.
//
// A viewer who may run the Space's events gets "Open team calendar", except where a Team / Public switch
// above already flips the view in place (SpaceCalendarViews), since that button would leave the page.

export type CalendarWorkspaceProps = Parameters<typeof CalendarWorkspace>[0]

export function CalendarWorkspace({
  slug,
  brandName,
  showTeamLink = false,
  initialYear,
  initialMonth1,
  monthPinned = false,
  guestEvents,
  guestFirstUse,
  subscribe,
  upcoming = null,
  memberLayers = [],
  skyMarkers,
  loadGuestMonth,
  eventOrigin,
  summary = null,
  nextUp = null,
}: {
  eventOrigin?: string
  /** The answer-first summary and the structured data (CalendarSeo), drawn with the Up next list. */
  summary?: ReactNode
  /** The first gathering ahead, for the line a month with nothing in it shows. */
  nextUp?: { title: string; when: string; year: number; month1: number } | null
  slug: string
  brandName: string
  /** The viewer may run this Space's events: draw the one button to the team calendar. */
  showTeamLink?: boolean
  initialYear: number
  initialMonth1: number
  /** The link named the month (`?y=&m=`): the browser leaves it where the link put it. */
  monthPinned?: boolean
  guestEvents: CalendarEvent[]
  guestFirstUse: boolean
  subscribe: ReactNode
  /** THE UP NEXT LIST (LIVE-520), server-rendered: what is next at this Space, beside the month on a wide
   *  screen and above it on a phone. Null when nothing is ahead, so no column and no heading over nothing. */
  upcoming?: ReactNode
  /** The layers a member may filter by, already reduced to the ones that would filter something
   *  (`memberLayerChoices`). Empty means no chips at all: a one-option filter changes nothing. */
  memberLayers?: readonly CalendarLayerKey[]
  /** THE SKY (LIVE-526), server-computed and handed straight to the grid. */
  skyMarkers?: readonly SkyMarker[]
  loadGuestMonth: (year: number, month1: number) => Promise<CalendarEvent[]>
}) {
  const [month, setMonth] = useState({ year: initialYear, month1: initialMonth1 })
  const [gridView, setGridView] = useState<'grid' | 'list'>('grid')
  const [hiddenLayers, setHiddenLayers] = useState<ReadonlySet<CalendarLayerKey>>(() => new Set())
  const toggleLayer = useCallback((key: CalendarLayerKey) => {
    setHiddenLayers((cur) => {
      const next = new Set(cur)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }, [])

  // Grid or List, the member's two surfaces (MEMBER_SURFACES). No cookie and no URL write: the
  // grid/list choice has never been in the address, so a share link stays clean.
  const surface = surfaceOf('guest', gridView)
  const selectSurface = useCallback((next: CalendarSurface) => {
    if (!MEMBER_SURFACES.includes(next)) return
    setGridView(viewForSurface(next, 'month', 'guest').gridView)
  }, [])

  const monthButtonRef = useRef<HTMLButtonElement | null>(null)
  const [jumpOpen, setJumpOpen] = useState(false)
  const [jumpYear, setJumpYear] = useState(month.year)
  const countByMonth = useMemo(() => countByMonthKey(guestEvents), [guestEvents])
  const closeJump = () => {
    setJumpOpen(false)
    monthButtonRef.current?.focus()
  }
  const step = (delta: number) => setMonth(addMonth(month.year, month.month1, delta))
  const today = () => {
    const now = new Date()
    setMonth({ year: now.getFullYear(), month1: now.getMonth() + 1 })
  }
  const now = new Date()
  const onCurrentMonth = month.year === now.getFullYear() && month.month1 === now.getMonth() + 1
  const hasMonth = surfaceHasMonth(surface, 'month')

  // The in-place Team / Public switch is above this calendar: its "Team view" is the way back, so the
  // button that would leave the page is not drawn.
  const inSwitch = useCalendarAudienceSwitch() != null
  const teamLink = showTeamLink && !inSwitch

  // What the month showing holds, so an empty month can say so instead of drawing a blank grid.
  const [monthItems, setMonthItems] = useState<number | null>(null)
  const onMonthItems = useCallback((items: CalendarEvent[]) => setMonthItems(items.length), [])
  const emptyMonth = hasMonth && gridView === 'grid' && monthItems === 0 && !guestFirstUse
  const nextIsLater = nextUp != null && (nextUp.year > month.year || (nextUp.year === month.year && nextUp.month1 > month.month1))

  // ONE ROW OF CONTROLS (owner 2026-11-30 rework). What you look at on the left (the month, its paging,
  // Month or Agenda), what you do on the right (the filter, the team door, Subscribe). It wraps on a
  // phone. The grid draws no month controls of its own here (`hostChrome`), so this row is how every
  // visitor, signed out included, leaves the month the page opened on.
  const pageBar = (
    <div data-calendar-page-header className="flex flex-col gap-2">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
          <div data-calendar-page-month data-calendar-page-month-jump className="relative flex min-w-0 items-center gap-1">
            <CalendarMonthTitle
              label={monthLabel(month.year, month.month1)}
              hasMonth={hasMonth}
              fallbackTitle="Gatherings"
              jumpOpen={jumpOpen}
              onToggleJump={() => {
                setJumpYear(month.year)
                setJumpOpen((o) => !o)
              }}
              buttonRef={monthButtonRef}
            />
            {hasMonth ? (
              <div data-calendar-page-paging className="shrink-0">
                <CalendarPaging onStep={step} onToday={today} onCurrentMonth={onCurrentMonth} />
              </div>
            ) : null}
          </div>
          <div data-calendar-page-view-switch className="flex shrink-0 items-center">
            <CalendarModeToggle surface={surface} onSelect={selectSurface} surfaces={MEMBER_SURFACES} />
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {memberLayers.length > 0 ? (
            <div data-calendar-page-layers className="flex shrink-0 items-center">
              <CalendarLayerChips layers={memberLayers} hidden={hiddenLayers} onToggle={toggleLayer} density="micro" />
            </div>
          ) : null}
          {teamLink && (
            <Button size="sm" variant="secondary" asChild>
              <Link
                href={audienceHref(slug, 'team')}
                title="Plan, pencil and run events on the team calendar"
                data-calendar-manager-link
                data-calendar-team-link
              >
                <LayoutDashboard className="h-4 w-4" aria-hidden />
                Open team calendar
              </Link>
            </Button>
          )}
          {subscribe}
        </div>
      </div>

      {/* The jump panel opens under the row, so opening it never reflows the controls. Escape closes it
          and hands focus back to the month button. */}
      {jumpOpen && hasMonth ? (
        <div
          className="rounded-card border border-border bg-surface px-3 pb-1 pt-2"
          onKeyDown={(e) => {
            if (e.key !== 'Escape') return
            e.preventDefault()
            e.stopPropagation()
            closeJump()
          }}
        >
          <MonthJumpPanel
            shownYear={month.year}
            shownMonth1={month.month1}
            jumpYear={jumpYear}
            onJumpYear={setJumpYear}
            countFor={(y, m1) => monthCount(countByMonth, y, m1)}
            onPick={(next) => {
              setMonth(next)
              closeJump()
            }}
          />
        </div>
      ) : null}
    </div>
  )

  return (
    <div
      className="@container"
      data-calendar-workspace
      data-calendar-view="guest"
    >
      <div className={upcoming ? 'grid gap-x-8 gap-y-6 @4xl:grid-cols-[minmax(0,1fr)_minmax(260px,320px)]' : 'grid gap-y-6'}>
        {/* UP NEXT first in reading order: above the month on a phone, beside it (right column) on a wide
            screen. It holds the crawler's summary too. */}
        {upcoming ? (
          <aside data-calendar-up-next className="min-w-0 space-y-3 @4xl:col-start-2 @4xl:row-start-1">
            {summary}
            {upcoming}
          </aside>
        ) : null}
        <div className={upcoming ? 'min-w-0 space-y-3 @4xl:col-start-1 @4xl:row-start-1' : 'min-w-0 space-y-3'}>
          {upcoming ? null : summary}
          {pageBar}
          {emptyMonth ? (
            <p data-calendar-empty-month className="rounded-card border border-border bg-surface px-4 py-3 text-body-sm text-muted">
              Nothing on in {monthLabel(month.year, month.month1).split(' ')[0]}.
              {nextUp && nextIsLater ? (
                <>
                  {' '}Next up: <span className="font-semibold text-text">{nextUp.title}</span>, {nextUp.when}.{' '}
                  <button
                    type="button"
                    className="font-semibold text-text underline underline-offset-4"
                    onClick={() => setMonth({ year: nextUp.year, month1: nextUp.month1 })}
                  >
                    Go to {monthLabel(nextUp.year, nextUp.month1).split(' ')[0]}
                  </button>
                </>
              ) : null}
            </p>
          ) : null}
          <EventCalendar
            events={guestEvents}
            eventOrigin={eventOrigin}
            skyMarkers={skyMarkers}
            initialYear={initialYear}
            initialMonth1={initialMonth1}
            monthPinned={monthPinned}
            loadMonth={loadGuestMonth}
            month={month}
            onMonthChange={setMonth}
            view={gridView}
            onViewChange={setGridView}
            hiddenLayers={hiddenLayers}
            onHiddenLayersChange={setHiddenLayers}
            onMonthItems={onMonthItems}
            /* ONE MONTH AT A TIME (owner 2026-11-30 rework): the row above names the month and pages it,
               so the grid draws no second month name and no run of empty months to scroll through. */
            monthFlow="page"
            /* The row above draws the month, the paging, the jump and the chips, so the grid draws none. */
            hostChrome
            hostViewSwitch
          />
          {guestFirstUse && (
            <EmptyState
              variant="first-use"
              title="Nothing on the calendar yet."
              description={`${brandName} has not published a gathering. Subscribe and new dates will land in your own calendar.`}
            />
          )}
        </div>
      </div>
    </div>
  )
}
