'use client'

import { useState, type ReactNode } from 'react'
import { cn } from '@/lib/utils'
import type { NeedsYouModel, NeedsYouTodo } from '@/lib/work/needs-you-core'
import { placeOnWeek, weekDays, type WeekPlace } from '@/lib/work/today-week-core'

// THE WEEK OVER TODAY (owner 2026-12-01, the simplify audit: "Seven day columns, no hours"). The coming
// seven days as seven columns above Today's list on a wide screen. A to-do dragged from the list (or from
// another day here) onto a day is due that day. The board (today-board.tsx) does the write through the
// calendar's own moveSpaceTodo, so the calendar shows the same move. lib/work/today-week-core.ts lays it
// out. A phone has no drag: there each row's Move menu sets the day instead.
//
// Styled by the console kit and semantic tokens only: Space themes never reach a console page.

/** What the board hands the grid: the drag in hand and the drop. */
export interface WeekHands {
  /** Spread on a to-do a person can pick up. Empty when it cannot move. */
  dragProps: (row: NeedsYouTodo) => Record<string, unknown>
  /** True while a to-do is in hand, so the grid lights its targets. */
  dragging: boolean
  /** A drop: the to-do in hand is due this day. */
  onDrop: (day: string) => void
}

function Chip({ row, hands }: { row: NeedsYouTodo; hands: WeekHands }) {
  return (
    <span
      {...hands.dragProps(row)}
      title={row.title}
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
  onDrop: () => void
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
        onDrop()
      }}
    >
      {children}
    </div>
  )
}

/** The seven days as columns. Hidden below the console's wide breakpoint, where the list stands alone. */
export function TodayWeek({ model, moves, done, hands }: { model: NeedsYouModel; moves: Readonly<Record<string, WeekPlace>>; done: ReadonlySet<string>; hands: WeekHands }) {
  const [over, setOver] = useState<string | null>(null)
  const days = weekDays(model.today)
  if (days.length === 0) return null
  const cols = placeOnWeek(model, days, moves, done)

  return (
    <section aria-label="This week" className="card overflow-hidden" data-today-week>
      <header className="flex items-baseline justify-between gap-2 border-b border-border px-3 py-2">
        <h2 className="text-body-sm font-semibold text-text">This week</h2>
        <p className="text-meta text-muted">Drag a to-do onto a day</p>
      </header>
      <div className="grid grid-cols-7">
        {cols.map((col) => {
          const name = col.day.isToday ? 'Today' : `${col.day.weekday} ${col.day.date}`
          return (
            <Target
              key={col.day.key}
              id={col.day.key}
              over={over}
              setOver={setOver}
              hands={hands}
              onDrop={() => hands.onDrop(col.day.key)}
              label={name}
              className="flex min-h-24 flex-col gap-1 border-l border-border p-1.5 first:border-l-0"
            >
              <p className={cn('text-meta', col.day.isToday ? 'font-semibold text-primary-strong' : 'text-muted')}>
                {col.day.isToday ? 'Today' : col.day.weekday} <span className="tabular-nums">{col.day.date}</span>
              </p>
              {col.rows.map((row) => (
                <Chip key={row.id} row={row} hands={hands} />
              ))}
            </Target>
          )
        })}
      </div>
    </section>
  )
}
