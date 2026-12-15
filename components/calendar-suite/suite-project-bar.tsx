import type { CSSProperties } from 'react'
import { projectBarLabel, type ProjectBar } from '@/lib/calendar/project-bars'

// A PROJECT ON THE CALENDAR (SCAN-1414): one bar from its start day to its due day, or a mark on the due
// day alone, on the Month and the Week. A press opens the project in Details, the same place a `?plan=`
// link opens it. Overdue reads in the danger tone and says so in words; a Done project steps back.
// Server-safe: the click is the caller's.

export function SuiteProjectBar({
  bar,
  style,
  selected,
  onOpen,
}: {
  bar: ProjectBar
  /** Where it sits in the caller's grid. */
  style: CSSProperties
  selected: boolean
  onOpen: (id: string) => void
}) {
  const label = projectBarLabel(bar)
  return (
    <button
      type="button"
      className="cal-pbar"
      style={style}
      data-overdue={bar.overdue || undefined}
      data-done={bar.done || undefined}
      data-derived={bar.derived || undefined}
      data-status={bar.status}
      data-starts={bar.startsHere || undefined}
      data-ends={bar.endsHere || undefined}
      data-selected={selected || undefined}
      aria-pressed={selected}
      aria-label={label}
      title={label}
      onClick={() => onOpen(bar.id)}
    >
      <span className="cal-pbar-t">{bar.title || 'Untitled project'}</span>
      {bar.overdue && bar.endsHere ? <span className="cal-pbar-flag">Overdue</span> : null}
    </button>
  )
}
