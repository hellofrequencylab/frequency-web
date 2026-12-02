import type { CSSProperties } from 'react'
import type { ChipModel } from '@/lib/calendar/planner/chip'
import { calendarLook } from '@/lib/calendar/planner/kinds'

// THE CHIP (README 1.3, section 6). One look for an item on the month grid: the kind's fill, border
// and text from the presentation table, the title over a line of option, short word, short time and
// flags. A run of days draws as a band that is rounded only where it truly starts and ends, and
// reaches across the cell gutters so it reads as one line. Server-safe: the click is the caller's.

/** A partner Space's mark: its initial in a ring. */
export function PartnerRing({ name }: { name: string }) {
  return (
    <span className="cal-ring" title={name} aria-label={name}>
      {name.slice(0, 1).toUpperCase()}
    </span>
  )
}

export function SuiteChip({
  model,
  selected,
  partner,
  onSelect,
  dragProps,
  overdue = false,
}: {
  model: ChipModel
  selected: boolean
  /** An open to-do whose day has passed: it keeps full strength and a warning dot on a faded day. */
  overdue?: boolean
  /** The name of the other Space on the Plan, when there is one. */
  partner?: string | null
  onSelect: (ref: ChipModel['ref']) => void
  /** What makes the chip draggable (use-suite-dnd), or nothing for a calendar that cannot be moved. */
  dragProps?: Record<string, unknown>
}) {
  const look = calendarLook(model.kind)
  const done = model.kind === 'todo' && model.struck
  const style: CSSProperties = {
    background: done ? 'var(--bg-sunken)' : look.bg,
    border: look.bd,
    color: done ? 'var(--text-faint)' : look.fg,
  }
  if (model.band) {
    const r = (on: boolean) => (on ? '10px' : '3px')
    style.borderRadius = `${r(model.startsHere)} ${r(model.endsHere)} ${r(model.endsHere)} ${r(model.startsHere)}`
    style.marginInline = `${model.startsHere ? 0 : -5}px ${model.endsHere ? 0 : -5}px`
    // A run reads as one bar: no seam where one day's piece meets the next. With a border on every side
    // each later day drew as an empty outlined box (fullscreen review 2026-11-30).
    if (!model.startsHere) style.borderLeftWidth = 0
    if (!model.endsHere) style.borderRightWidth = 0
  }
  // A to-do says nothing in its meta line: its colour already names the kind, and a "TO-DO" caption on
  // every chip only pushed the title into one cut-off line (owner 2026-11-30, readability pass).
  // The caption spells the kind out ("Private", not "PRIV"): a clipped word read as a typo.
  const word = model.kind === 'todo' || !model.word ? '' : look.word
  const meta = [model.option, word, model.time, ...model.flags].filter(Boolean).join(' · ')
  return (
    <button
      type="button"
      className="cal-chip"
      style={style}
      data-kind={model.kind}
      data-band={model.band || undefined}
      data-selected={selected || undefined}
      data-struck={model.struck || undefined}
      data-overdue={overdue || undefined}
      aria-pressed={selected}
      title={model.label}
      aria-label={overdue ? `${model.label} · overdue` : model.label}
      onClick={() => onSelect(model.ref)}
      {...dragProps}
    >
      {overdue ? <span className="cal-chip-due" aria-hidden /> : null}
      <span className="cal-chip-text">
        <span className="cal-chip-t">{model.title || ' '}</span>
        <span className="cal-chip-m">{meta || ' '}</span>
      </span>
      {partner ? <PartnerRing name={partner} /> : null}
    </button>
  )
}
