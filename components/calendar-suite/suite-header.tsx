'use client'

import { useEffect, useRef, useState } from 'react'
import { FqIcon } from '@/components/frequency/icon'
import { IconButton, IconLink } from '@/components/ui/icon-button'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { CalendarAudienceToggle } from './audience-toggle'
import type { CalendarHome } from '@/lib/calendar/audience'
import { addDays, weekStartOnOrBefore, monthDayLabel, weekdayName } from '@/lib/calendar/planner/days'
import { monthName } from '@/lib/calendar/planner/month'
import {
  PLAN_LAYOUTS,
  SUITE_TAB_LABEL,
  SUITE_VIEWS,
  SUITE_VIEW_LABEL,
  isPlanView,
  tabOf,
  viewForTab,
  type PlanLayout,
  type SuiteView,
} from '@/lib/calendar/planner/suite-model'

// THE HEADER (README 1.2, layout 1a): the month as a title that opens the jump panel, the sign line
// under it, the paging pill, the seven-segment view control, and the two buttons on the right. On a
// narrow console the title row carries the button that opens the sidebar.

const MONTH_CELLS = Array.from({ length: 12 }, (_, i) => i + 1)

/** The title a view reads: the month, the day, or the week. */
function titleFor(view: SuiteView, cursor: string): string {
  if (view === 'list') return 'All Plans'
  if (view === 'board') return 'Plans by stage'
  if (view === 'timeline') return 'Next nine weeks'
  if (view === 'day') return `${weekdayName(cursor)}, ${monthDayLabel(cursor)}`
  if (view === 'week') {
    const start = weekStartOnOrBefore(cursor)
    const end = addDays(start, 6)
    return end.slice(0, 7) === start.slice(0, 7)
      ? `${monthDayLabel(start)} to ${Number(end.slice(8, 10))}`
      : `${monthDayLabel(start)} to ${monthDayLabel(end)}`
  }
  return `${monthName(cursor.slice(0, 7))} ${cursor.slice(0, 4)}`
}

function JumpPanel({
  ym,
  todayYm,
  minYm,
  maxYm,
  counts,
  onPick,
  onClose,
}: {
  ym: string
  todayYm: string
  minYm: string
  maxYm: string
  counts: ReadonlyMap<string, number>
  onPick: (ym: string) => void
  onClose: () => void
}) {
  const [year, setYear] = useState(Number(ym.slice(0, 4)))
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const away = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node) && !(e.target as HTMLElement).closest('[data-jump-trigger]')) onClose()
    }
    document.addEventListener('pointerdown', away)
    return () => document.removeEventListener('pointerdown', away)
  }, [onClose])
  return (
    <div className="cal-jump fq-glass" ref={box} role="dialog" aria-label="Jump to a month">
      <div className="cal-jump-bar">
        <IconButton label="Previous year" variant="plain" onClick={() => setYear((y) => y - 1)}>
          <FqIcon name="chevron" size={16} className="cal-flip" />
        </IconButton>
        <span className="cal-jump-year">{year}</span>
        <IconButton label="Next year" variant="plain" onClick={() => setYear((y) => y + 1)}>
          <FqIcon name="chevron" size={16} />
        </IconButton>
      </div>
      <div className="cal-jump-grid">
        {MONTH_CELLS.map((m) => {
          const key = `${year}-${String(m).padStart(2, '0')}`
          const n = counts.get(key) ?? 0
          const out = key < minYm || key > maxYm
          return (
            <button
              type="button"
              key={key}
              className="cal-jump-cell"
              data-current={key === ym || undefined}
              data-today={key === todayYm || undefined}
              disabled={out}
              onClick={() => onPick(key)}
            >
              <span>{monthName(key).slice(0, 3)}</span>
              <span className="cal-as">{n > 0 ? n : ' '}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

export function SuiteHeader({
  view,
  cursor,
  todayYm,
  minYm,
  maxYm,
  sign,
  zoneLabel,
  counts,
  jumpOpen,
  onJump,
  onView,
  onPage,
  onToday,
  onPickMonth,
  onRail,
  onAsk,
  onSettings,
  slug,
  teamRoomHref,
  planLayout,
  home = 'console',
}: {
  view: SuiteView
  /** The Plans layout used last, which the Plans tab opens on. */
  planLayout: PlanLayout
  cursor: string
  todayYm: string
  minYm: string
  maxYm: string
  /** The Sun sign line's pieces, or null when the sky is off or does not reach. */
  sign: { sign: string; house: number } | null
  zoneLabel: string
  counts: ReadonlyMap<string, number>
  jumpOpen: boolean
  onJump: (open: boolean) => void
  onView: (view: SuiteView) => void
  onPage: (delta: -1 | 1) => void
  onToday: () => void
  onPickMonth: (ym: string) => void
  onRail: () => void
  onAsk: () => void
  /** Opens the settings sheet. */
  onSettings: () => void
  /** The Space, for the Team view / Public view toggle. */
  slug: string
  /** The Space team room (SCAN-1350): one tap from the calendar to where the team talks. */
  teamRoomHref: string | null
  /** Console or the Space's Calendar tab: which page the team side of the switch is. */
  home?: CalendarHome
}) {
  const ym = cursor.slice(0, 7)
  const plans = isPlanView(view)
  return (
    <header className="cal-head">
      <div className="cal-titlebox">
        <IconButton label="Open the sidebar" variant="tinted" className="cal-rail-btn" onClick={onRail}>
          <FqIcon name="filter" size={16} />
        </IconButton>
        <div className="cal-titlewrap">
          {plans ? (
            // Every Plan, not a month: there is no month to jump to.
            <div className="cal-title">
              <h2>{titleFor(view, cursor)}</h2>
            </div>
          ) : (
            <button
              type="button"
              className="cal-title"
              data-jump-trigger
              aria-expanded={jumpOpen}
              aria-haspopup="dialog"
              onClick={() => onJump(!jumpOpen)}
            >
              <h2>{titleFor(view, cursor)}</h2>
              <FqIcon name="chevron" size={16} className="cal-down" />
            </button>
          )}
          <p className="cal-serif cal-sign">
            {sign ? (
              <>
                <FqIcon name={`house-${String(sign.house).padStart(2, '0')}` as 'house-01'} size={14} />
                Sun in {sign.sign} · {zoneLabel}
              </>
            ) : (
              zoneLabel
            )}
          </p>
          {jumpOpen && !plans ? (
            <JumpPanel
              ym={ym}
              todayYm={todayYm}
              minYm={minYm}
              maxYm={maxYm}
              counts={counts}
              onPick={(next) => {
                onJump(false)
                onPickMonth(next)
              }}
              onClose={() => onJump(false)}
            />
          ) : null}
        </div>
      </div>
      {/* On the Space's own Calendar tab the Admin / Public switch sits above the suite and flips in place
          (components/calendar-suite/space-calendar-views.tsx), so the header draws no second one. */}
      {home === 'tab' ? null : (
        <div className="cal-audience">
          <CalendarAudienceToggle slug={slug} audience="team" home={home} />
        </div>
      )}
      {plans ? null : (
        <div className="cal-paging" role="group" aria-label="Page through time">
          <IconButton label="Previous" variant="plain" onClick={() => onPage(-1)}>
            <FqIcon name="chevron" size={16} className="cal-flip" />
          </IconButton>
          <button type="button" className="cal-today" onClick={onToday}>
            Today
          </button>
          <IconButton label="Next" variant="plain" onClick={() => onPage(1)}>
            <FqIcon name="chevron" size={16} />
          </IconButton>
        </div>
      )}
      <div className="cal-views">
        <SegmentedControl
          label="Calendar views"
          value={tabOf(view)}
          onChange={(tab) => onView(viewForTab(tab, planLayout))}
          size="sm"
          segments={SUITE_VIEWS.map((v) => ({ value: v, label: SUITE_TAB_LABEL[v] }))}
        />
        {plans ? (
          // Board, List and Timeline are one set of Plans, sorted three ways (SCAN-1349).
          <SegmentedControl
            label="Show Plans as"
            value={view}
            onChange={onView}
            size="sm"
            segments={PLAN_LAYOUTS.map((v) => ({ value: v, label: SUITE_VIEW_LABEL[v] }))}
          />
        ) : null}
      </div>
      <div className="cal-acts">
        {teamRoomHref && (
          <IconLink label="Team room" variant="tinted" href={teamRoomHref}>
            <FqIcon name="message" size={16} />
          </IconLink>
        )}
        <IconButton label="Calendar settings" variant="tinted" onClick={onSettings}>
          <FqIcon name="settings" size={16} />
        </IconButton>
        <button type="button" className="btn cal-ask" onClick={onAsk}>
          <FqIcon name="vera" size={16} />
          <span className="cal-ask-t">Ask Vera or search</span>
          <kbd className="cal-kbd">/</kbd>
        </button>
      </div>
    </header>
  )
}

