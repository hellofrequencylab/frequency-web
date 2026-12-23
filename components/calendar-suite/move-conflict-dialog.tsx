'use client'

import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { clockLabel } from '@/lib/calendar/planner/days'
import { shortDateLabel } from '@/lib/calendar/short-date'
import type { reviewMove } from '@/lib/calendar/planner/clash'

export function MoveConflictDialog({ conflicts, onCancel, onConfirm, choices, onChoose }: {
  choices?: number[]
  onChoose?: (time: number) => void
  conflicts: ReturnType<typeof reviewMove>
  onCancel: () => void
  onConfirm: () => void
}) {
  return (
    <Dialog open onClose={onCancel} ariaLabelledBy="calendar-conflict-title" className="max-w-md">
      <div className="w-full space-y-4 rounded-card border border-border bg-surface p-6 lift-3">
        <h2 id="calendar-conflict-title" className="text-body font-bold text-text">Review a scheduling conflict</h2>
        <p className="text-body-sm text-muted">This move overlaps time that is already taken. Nothing has changed yet.</p>
        <ul className="max-h-48 space-y-2 overflow-auto text-body-sm text-text">
          {conflicts.map(row => <li key={row.id}>{shortDateLabel(row.date)} · {row.title}</li>)}
        </ul>
        {choices && onChoose && <div className="space-y-2">
          <p className="text-body-sm text-muted">{choices.length ? 'Move to another gap on this calendar. We’ll check it again before saving.' : 'No nearby gaps on this day. Keep the original time to choose another date.'}</p>
          <div className="flex flex-wrap gap-2">{choices.map(time =>
            <Button key={time} type="button" variant="secondary" onClick={() => onChoose(time)}>{clockLabel(time)}</Button>)}</div>
        </div>}
        <div className="flex flex-wrap gap-3">
          <Button type="button" variant="secondary" onClick={onCancel}>Keep original time</Button>
          <Button type="button" variant="primary" onClick={onConfirm}>Move anyway</Button>
        </div>
      </div>
    </Dialog>
  )
}
