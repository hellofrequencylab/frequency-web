'use client'

// THE TIMELINE LAYOUT (owner 2026-12-15: "timeline views"). Work drawn as bars on a line of days, under the
// same groups the view bar picks. One window for every row: 2 weeks, 6 weeks or a quarter, stepped Earlier
// and Later. A bar opens its item; dragging a bar moves its days by whole days. The maths is
// lib/work-views/timeline.ts; this file only draws it. It knows nothing about projects, so the To-dos
// screen draws on it too.

import { useRef, useState, useSyncExternalStore, type PointerEvent as ReactPointerEvent } from 'react'
import { Button } from '@/components/ui/button'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { dayLabel, monthDayLabel } from '@/lib/calendar/planner/days'
import {
  TIMELINE_ZOOM_CHOICES,
  defaultTimelineZoom,
  TIMELINE_ZOOM_LABELS,
  dragDays,
  shiftTimeline,
  timelineBar,
  timelineDayLeft,
  timelineTicks,
  timelineWindow,
  type TimelineWindow,
  type TimelineZoom,
} from '@/lib/work-views/timeline'

export interface TimelineRow {
  id: string
  title: string
  /** First and last day drawn, or null for work with no days yet. */
  from: string | null
  to: string | null
  tone: 'active' | 'overdue' | 'done' | 'deferred'
  /** True when nobody set these days: they were read off the work's own dates and to-dos. */
  derived?: boolean
  /** A short line under the title ("Event", "3 of 5 to-dos"). */
  meta?: string
}

export interface TimelineGroup {
  key: string
  label: string
  rows: TimelineRow[]
}

// A PHONE (below the md width). False on the server and on the first paint, so the markup always matches.
const NARROW = '(max-width: 767px)'
function subscribeNarrow(onChange: () => void) {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {}
  const mq = window.matchMedia(NARROW)
  mq.addEventListener('change', onChange)
  return () => mq.removeEventListener('change', onChange)
}
const isNarrow = () => typeof window !== 'undefined' && Boolean(window.matchMedia) && window.matchMedia(NARROW).matches

const ZOOM_SEGMENTS = TIMELINE_ZOOM_CHOICES.map((z) => ({ value: z, label: TIMELINE_ZOOM_LABELS[z] }))

const TONE: Record<TimelineRow['tone'], string> = {
  active: 'border-primary bg-primary-bg text-text',
  overdue: 'border-danger bg-danger-bg text-text',
  done: 'border-success bg-success-bg text-muted',
  deferred: 'border-border-strong bg-canvas text-muted',
}

const TONE_WORD: Record<TimelineRow['tone'], string> = { active: 'Active', overdue: 'Overdue', done: 'Done', deferred: 'Deferred' }

/** What a screen reader hears for a bar: "Spring retreat, Wed, Dec 2 to Fri, Dec 11, Active". */
function barLabel(row: TimelineRow): string {
  const days = row.from && row.to ? (row.from === row.to ? dayLabel(row.from) : `${dayLabel(row.from)} to ${dayLabel(row.to)}`) : 'no dates yet'
  return `${row.title || 'Untitled'}, ${days}${row.derived ? ', from its dates and to-dos' : ''}, ${TONE_WORD[row.tone]}`
}

export function Timeline({
  groups,
  today,
  label,
  showGroupHeads = true,
  onOpen,
  onMove,
  busy = false,
}: {
  groups: readonly TimelineGroup[]
  /** Today's day key in the Space's own time zone. */
  today: string
  /** Accessible name for the whole Timeline ("Projects on a timeline"). */
  label: string
  showGroupHeads?: boolean
  onOpen: (id: string) => void
  /** A bar dragged by whole days. Absent when the person cannot change the days; derived bars never move. */
  onMove?: (id: string, deltaDays: number) => void
  busy?: boolean
}) {
  // It opens on one week on a phone and six weeks anywhere wider; a zoom the person picks then stays.
  const narrow = useSyncExternalStore(subscribeNarrow, isNarrow, () => false)
  const [picked, setZoom] = useState<TimelineZoom | null>(null)
  const zoom = picked ?? defaultTimelineZoom(narrow)
  const [anchor, setAnchor] = useState(today)
  const [showUndated, setShowUndated] = useState(false)
  const win = timelineWindow(zoom, anchor)
  const ticks = timelineTicks(win, zoom)
  const todayLeft = timelineDayLeft(today, win)
  const undated = groups.reduce((n, g) => n + g.rows.filter((r) => !r.from).length, 0)
  const dated = groups.reduce((n, g) => n + g.rows.filter((r) => r.from).length, 0)
  const drawn = groups
    .map((g) => ({ ...g, rows: g.rows.filter((r) => showUndated || r.from) }))
    .filter((g) => g.rows.length > 0)

  return (
    <div className="space-y-3" data-timeline data-timeline-zoom={zoom} aria-busy={busy || undefined}>
      <div className="flex flex-wrap items-center gap-2">
        <SegmentedControl label="Timeline zoom" value={zoom} onChange={setZoom} segments={ZOOM_SEGMENTS} />
        <div className="flex items-center gap-1">
          <Button type="button" variant="ghost" size="sm" onClick={() => setAnchor((a) => shiftTimeline(a, zoom, -1))}>
            Earlier
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => setAnchor(today)} disabled={anchor === today}>
            Today
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => setAnchor((a) => shiftTimeline(a, zoom, 1))}>
            Later
          </Button>
        </div>
        <p className="text-meta text-muted" aria-live="polite" data-timeline-range>
          {monthDayLabel(win.start)} to {monthDayLabel(win.end)}
        </p>
      </div>

      {dated === 0 && !showUndated ? (
        <p className="rounded-card border border-border bg-canvas p-4 text-body-sm text-muted">
          Nothing here has a day yet. Give a project a start or due day, or a to-do a due day, and it draws here.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-card border border-border bg-surface">
          <div role="group" aria-label={label} className="min-w-[44rem]">
            <div className="grid grid-cols-[minmax(9rem,15rem)_1fr] border-b border-border">
              <div className="px-3 py-2 text-meta font-semibold text-subtle">Name</div>
              <div className="relative h-8" aria-hidden>
                {ticks.map((t) => (
                  <span key={t.key} className="absolute top-0 flex h-full items-center border-l border-border pl-1 text-meta text-subtle" style={{ left: `${t.left}%` }}>
                    {t.label}
                  </span>
                ))}
              </div>
            </div>
            {drawn.map((g) => (
              <section key={g.key} aria-label={`${g.label}, ${g.rows.length}`} data-work-group={g.key}>
                {showGroupHeads ? (
                  <h2 className="border-b border-border bg-canvas px-3 py-1.5 text-body-sm font-semibold text-text">
                    {g.label} <span className="text-meta font-normal text-subtle">{g.rows.length}</span>
                  </h2>
                ) : null}
                <ul>
                  {g.rows.map((row) => (
                    <TimelineLine key={row.id} row={row} win={win} ticks={ticks} todayLeft={todayLeft} onOpen={onOpen} onMove={onMove} onJump={setAnchor} busy={busy} />
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </div>
      )}

      {undated > 0 ? (
        <p className="text-meta text-muted">
          {undated === 1 ? '1 has no dates yet.' : `${undated} have no dates yet.`}{' '}
          <button type="button" className="font-semibold text-primary-strong underline-offset-2 hover:underline" aria-expanded={showUndated} onClick={() => setShowUndated((v) => !v)}>
            {showUndated ? 'Hide them' : 'Show them'}
          </button>
        </p>
      ) : null}
    </div>
  )
}

function TimelineLine({
  row,
  win,
  ticks,
  todayLeft,
  onOpen,
  onMove,
  onJump,
  busy,
}: {
  row: TimelineRow
  win: TimelineWindow
  ticks: readonly { key: string; left: number }[]
  todayLeft: number | null
  onOpen: (id: string) => void
  onMove?: (id: string, deltaDays: number) => void
  onJump: (day: string) => void
  busy: boolean
}) {
  const track = useRef<HTMLDivElement>(null)
  // A drag in progress: where the pointer went down and how far it has gone, in pixels.
  const [drag, setDrag] = useState<{ x: number; dx: number; width: number } | null>(null)
  // A drag that moved the bar must not also open it on the click that follows the pointer coming up.
  const dragged = useRef(false)
  const bar = row.from && row.to ? timelineBar({ from: row.from, to: row.to }, win) : null
  const movable = Boolean(onMove) && !row.derived && !busy
  const delta = drag ? dragDays(drag.dx, drag.width, win.days) : 0

  const down = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (!movable || e.button !== 0) return
    const width = track.current?.getBoundingClientRect().width ?? 0
    if (!(width > 0)) return
    dragged.current = false
    // Keep the moves coming to this bar when the pointer leaves it. A pointer that already lifted cannot
    // be captured; the drag then simply ends where the bar's own events end.
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      /* no live pointer to capture */
    }
    setDrag({ x: e.clientX, dx: 0, width })
  }
  const move = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (!drag) return
    setDrag({ ...drag, dx: e.clientX - drag.x })
  }
  const up = () => {
    if (!drag) return
    setDrag(null)
    if (delta !== 0) {
      dragged.current = true
      onMove?.(row.id, delta)
    }
  }

  return (
    <li className="grid grid-cols-[minmax(9rem,15rem)_1fr] border-b border-border last:border-b-0" data-timeline-row={row.id}>
      <div className="min-w-0 px-3 py-2">
        <button type="button" className="block max-w-full truncate text-left text-body-sm font-semibold text-text hover:underline" onClick={() => onOpen(row.id)}>
          {row.title || 'Untitled'}
        </button>
        {row.meta ? <p className="truncate text-meta text-subtle">{row.meta}</p> : null}
      </div>
      <div ref={track} className="relative min-h-11" data-timeline-track>
        {ticks.map((t) => (
          <span key={t.key} aria-hidden className="absolute inset-y-0 border-l border-border" style={{ left: `${t.left}%` }} />
        ))}
        {todayLeft !== null ? <span aria-hidden data-timeline-today className="absolute inset-y-0 border-l-2 border-primary" style={{ left: `${todayLeft}%` }} /> : null}
        {bar ? (
          <button
            type="button"
            aria-label={barLabel(row)}
            title={movable ? 'Drag to move its days' : undefined}
            data-timeline-bar={row.id}
            data-derived={row.derived ? '' : undefined}
            data-moving={delta !== 0 ? delta : undefined}
            className={`absolute top-2 h-7 truncate rounded-card border px-2 text-left text-meta font-semibold ${TONE[row.tone]} ${row.derived ? 'border-dashed' : ''} ${movable ? 'cursor-grab touch-none active:cursor-grabbing' : ''}`}
            style={{ left: `${bar.left}%`, width: `${bar.width}%`, minWidth: '0.75rem', transform: drag ? `translateX(${drag.dx}px)` : undefined }}
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={() => setDrag(null)}
            onClick={() => {
              if (dragged.current) {
                dragged.current = false
                return
              }
              onOpen(row.id)
            }}
          >
            {delta !== 0 ? `${delta > 0 ? '+' : ''}${delta} ${Math.abs(delta) === 1 ? 'day' : 'days'}` : row.title || 'Untitled'}
          </button>
        ) : row.from && row.to ? (
          // Its days are off the window: one tap brings them into view.
          <button
            type="button"
            className={`absolute top-2.5 text-meta font-semibold text-primary-strong underline-offset-2 hover:underline ${row.to < win.start ? 'left-2' : 'right-2'}`}
            onClick={() => onJump(row.from as string)}
          >
            {row.to < win.start ? `Earlier, ${monthDayLabel(row.from)}` : `Later, ${monthDayLabel(row.from)}`}
          </button>
        ) : (
          <span className="absolute left-2 top-2.5 text-meta text-subtle">No dates yet</span>
        )}
      </div>
    </li>
  )
}
