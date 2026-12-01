'use client'

import { useState, type DragEvent, type ReactNode } from 'react'
import { clockLabel } from '@/lib/calendar/planner/days'
import { cn } from '@/lib/utils'
import type { NeedsYouModel, NeedsYouTodo } from '@/lib/work/needs-you-core'
import { WEEK_FIRST_HOUR, WEEK_LAST_HOUR, hourLabel, placeOnWeek, slotMinute, weekDays, type WeekPlace } from '@/lib/work/today-week-core'

// THE WEEK BESIDE TODAY (Phase 4 of the unified Projects plan: "Drag from Today onto a time on Week").
// The coming seven days as a time grid next to Today's list. A to-do dragged from the list (or from
// another hour here) onto an hour row is planned for that day at that time; dropped on the strip under a
// day's name it is due that day with no time. The board (today-board.tsx) does the write through the
// calendar's own moveSpaceTodo, so the calendar's Week shows the same block. lib/work/today-week-core.ts
// lays it out. A phone has no drag: there each row's Plan button sets the day and time instead.
//
// Styled by the console kit and semantic tokens only: Space themes never reach a console page.

/** What the board hands the grid: the drag in hand and the drop. */
export interface WeekHands {
  /** Spread on a to-do a person can pick up. Empty when it cannot move. */
  dragProps: (row: NeedsYouTodo) => Record<string, unknown>
  /** True while a to-do is in hand, so the grid lights its targets. */
  dragging: boolean
  /** A drop: the to-do in hand goes to this day, at this minute or all day (null). */
  onDrop: (day: string, startMin: number | null) => void
}

const HOURS = Array.from({ length: WEEK_LAST_HOUR - WEEK_FIRST_HOUR + 1 }, (_, i) => WEEK_FIRST_HOUR + i)

function Chip({ row, time, hands }: { row: NeedsYouTodo; time?: string; hands: WeekHands }) {
  return (
    <span
      {...hands.dragProps(row)}
      title={time ? `${time} · ${row.title}` : row.title}
      className="block truncate rounded-sm bg-primary-bg px-1 text-meta text-primary-strong [&[draggable=true]]:cursor-grab"
      data-week-chip={row.id}
    >
      {row.title}
    </span>
  )
}

function Target({ id, over, setOver, hands, onDrop, className, children, label }: {
  id: string
  over: string | null
  setOver: (id: string | null) => void
  hands: WeekHands
  onDrop: (e: DragEvent<HTMLDivElement>) => void
  className?: string
  children?: ReactNode
  label: string
}) {
  return (
    <div
      role="group"
      aria-label={label}
      data-week-slot={id}
      className={cn('min-w-0 transition-colors motion-reduce:transition-none', hands.dragging && 'bg-surface-elevated/40', over === id && 'bg-primary-bg', className)}
      onDragOver={(e) => {
        if (!hands.dragging) return
        // Without this the browser never fires a drop here.
        e.preventDefault()
        e.dataTransfer.dropEffect = 'move'
        if (over !== id) setOver(id)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null) && over === id) setOver(null)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setOver(null)
        onDrop(e)
      }}
    >
      {children}
    </div>
  )
}

/** The seven days as a grid. Hidden below the console's wide breakpoint, where the list stands alone. */
export function TodayWeek({ model, moves, done, hands }: { model: NeedsYouModel; moves: Readonly<Record<string, WeekPlace>>; done: ReadonlySet<string>; hands: WeekHands }) {
  const [over, setOver] = useState<string | null>(null)
  const days = weekDays(model.today)
  if (days.length === 0) return null
  const cols = placeOnWeek(model, days, moves, done)
  const grid = { gridTemplateColumns: '2.75rem repeat(7, minmax(0, 1fr))' }

  return (
    <section aria-label="This week" className="card overflow-hidden" data-today-week>
      <header className="flex items-baseline justify-between gap-2 border-b border-border px-3 py-2">
        <h2 className="text-body-sm font-semibold text-text">This week</h2>
        <p className="text-meta text-muted">Drag a to-do onto a time</p>
      </header>
      <div className="grid border-b border-border" style={grid}>
        <span aria-hidden />
        {cols.map(({ day }) => (
          <p key={day.key} className={cn('px-1 py-1.5 text-center text-meta', day.isToday ? 'font-semibold text-primary-strong' : 'text-muted')}>
            <span className="block">{day.isToday ? 'Today' : day.weekday}</span>
            <span className="block tabular-nums">{day.date}</span>
          </p>
        ))}
      </div>
      <div className="grid border-b border-border" style={grid}>
        <span className="self-center px-1 text-meta text-muted">All day</span>
        {cols.map((col) => (
          <Target
            key={col.day.key}
            id={`${col.day.key}|day`}
            over={over}
            setOver={setOver}
            hands={hands}
            onDrop={() => hands.onDrop(col.day.key, null)}
            label={`${col.day.isToday ? 'Today' : `${col.day.weekday} ${col.day.date}`}, all day`}
            className="flex min-h-9 flex-col gap-0.5 border-l border-border p-0.5"
          >
            {col.allDay.map((row) => (
              <Chip key={row.id} row={row} hands={hands} />
            ))}
          </Target>
        ))}
      </div>
      <div className="max-h-[32rem] overflow-y-auto">
        {HOURS.map((hour) => (
          <div key={hour} className="grid border-b border-border last:border-b-0" style={grid}>
            <span className="px-1 pt-0.5 text-right text-meta tabular-nums text-muted">{hourLabel(hour)}</span>
            {cols.map((col) => (
              <Target
                key={col.day.key}
                id={`${col.day.key}|${hour}`}
                over={over}
                setOver={setOver}
                hands={hands}
                onDrop={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect()
                  const fraction = rect.height > 0 ? (e.clientY - rect.top) / rect.height : 0
                  hands.onDrop(col.day.key, slotMinute(hour, fraction))
                }}
                label={`${col.day.isToday ? 'Today' : `${col.day.weekday} ${col.day.date}`}, ${hourLabel(hour)}`}
                className="flex min-h-9 flex-col gap-0.5 border-l border-border p-0.5"
              >
                {col.timed
                  .filter((t) => t.hour === hour)
                  .map((t) => (
                    <Chip key={t.row.id} row={t.row} time={clockLabel(t.startMin)} hands={hands} />
                  ))}
              </Target>
            ))}
          </div>
        ))}
      </div>
    </section>
  )
}
