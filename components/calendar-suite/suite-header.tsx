'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { FqIcon } from '@/components/frequency/icon'
import { IconButton, IconLink } from '@/components/ui/icon-button'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { CalendarAudienceToggle } from './audience-toggle'
import { useCalendarAudienceSwitch } from './audience-switch'
import { SuiteFullscreenToggle } from './suite-fullscreen'
import type { CalendarHome } from '@/lib/calendar/audience'
import { addDays, weekStartOnOrBefore, monthDayLabel, weekdayName } from '@/lib/calendar/planner/days'
import { monthName } from '@/lib/calendar/planner/month'
import { SUITE_TAB_LABEL, SUITE_VIEWS, tabOf, type SuiteView } from '@/lib/calendar/planner/suite-model'

// THE HEADER (README 1.2, layout 1a): the controls on one row, and the title that heads the sidebar.

const MONTH_CELLS = Array.from({ length: 12 }, (_, i) => i + 1)

/** The title a view reads: the month, the day, or the week. */
function titleFor(view: SuiteView, cursor: string): string {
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
      const t = e.target as HTMLElement
      if (box.current && !box.current.contains(t) && !t.closest('[data-jump-trigger]') && !t.closest('.cal-jump')) onClose()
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

/**
 * The calendar's title: the month (or week, or day) as a button that opens the jump panel, one quiet
 * line under it, and the Needs-you line. On a wide calendar it heads the sidebar, above the small
 * month; when the sidebar folds away it heads the header row instead (owner 2026-11-30 polish:
 * "Move November 2026 left, above the thumbnail calendar").
 */
export function SuiteTitle({
  view,
  cursor,
  todayYm,
  minYm,
  maxYm,
  meta,
  counts,
  jumpOpen,
  onJump,
  onPickMonth,
  needs = null,
}: {
  view: SuiteView
  cursor: string
  todayYm: string
  minYm: string
  maxYm: string
  /** The quiet line under the title: the time zone and how many gatherings are coming. */
  meta: string
  counts: ReadonlyMap<string, number>
  jumpOpen: boolean
  onJump: (open: boolean) => void
  onPickMonth: (ym: string) => void
  needs?: ReactNode
}) {
  const ym = cursor.slice(0, 7)
  return (
    <div className="cal-titlewrap">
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
      {jumpOpen ? (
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
      <p className="cal-meta">{meta}</p>
      {needs}
    </div>
  )
}

/** The quiet line under the title. The Sun sign is not here: the month band and the day cells say it
 *  on its day (owner 2026-11-30: "Remove the sun in sag line from the head"). */
export function titleMeta(zoneLabel: string, upcomingCount: number): string {
  // "Pacific Standard Time" wrapped the line onto two; the season half is noise in a title (fullscreen
  // review 2026-11-30), so it reads "Pacific Time".
  const zone = zoneLabel.replace(/ (Standard|Daylight) Time$/, ' Time')
  return upcomingCount > 0 ? `${zone} · ${upcomingCount} upcoming event${upcomingCount === 1 ? '' : 's'}` : zone
}

/**
 * THE HEADER ROW: every control on one line (owner 2026-11-30 polish: "Arrange head section so all
 * controls and buttons are on one line"). Team / Public, paging, the view switch, then the room,
 * settings, fullscreen and Ask buttons. The title joins this row only when the sidebar is folded.
 */
export function SuiteHeader({
  title,
  view,
  onView,
  onPage,
  onToday,
  onRail,
  onAsk,
  onSettings,
  slug,
  teamRoomHref,
  home = 'console',
}: {
  /** The SuiteTitle, drawn here only while the sidebar is folded away. */
  title: ReactNode
  view: SuiteView
  onView: (view: SuiteView) => void
  onPage: (delta: -1 | 1) => void
  onToday: () => void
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
  const audienceSwitch = useCalendarAudienceSwitch()
  return (
    <header className="cal-head">
      <IconButton label="Open the sidebar" variant="tinted" className="cal-rail-btn" onClick={onRail}>
        <FqIcon name="filter" size={16} />
      </IconButton>
      <div className="cal-titlebox">{title}</div>
      {/* Inside SpaceCalendarViews (the console and the Space's Calendar tab alike) the Team / Public switch
          flips the view in place, so a console link never leaves the console (owner 2026-11-30: "Public / Team
          views should always be on the same page"). Without it, the switch is a pair of links. */}
      {audienceSwitch ? (
        <div className="cal-audience">{audienceSwitch}</div>
      ) : home === 'tab' ? null : (
        <div className="cal-audience">
          <CalendarAudienceToggle slug={slug} audience="team" home={home} />
        </div>
      )}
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
      <div className="cal-views">
        <SegmentedControl
          label="Calendar views"
          value={tabOf(view)}
          onChange={onView}
          size="sm"
          segments={SUITE_VIEWS.map((v) => ({ value: v, label: SUITE_TAB_LABEL[v] }))}
        />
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
        <SuiteFullscreenToggle />
        <button type="button" className="btn cal-ask" onClick={onAsk}>
          <FqIcon name="vera" size={16} />
          <span className="cal-ask-t">Ask Vera or search</span>
          <kbd className="cal-kbd">/</kbd>
        </button>
      </div>
    </header>
  )
}
