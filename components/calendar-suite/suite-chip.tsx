import type { CSSProperties } from 'react'
import type { ChipModel } from '@/lib/calendar/planner/chip'
import { calendarLook, isNamedMeeting } from '@/lib/calendar/planner/kinds'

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
  const isTodo = model.kind === 'todo'
  const done = isTodo && model.struck
  // ONE LINE, LIKE A PAPER DIARY (owner 2026-12-14: "google cal seems way cleaner"). A timed item on the month
  // is a coloured dot, the time and the title on one line, with no card around it: the fill and border are
  // kept for runs (all-day and multi-day bands), which read as bars. A Busy block is the same line in a
  // quieter grey with a hollow dot, never a hatched card. A to-do keeps its check ring and plain text.
  const dotted = !isTodo && !model.band
  // A booking, a team meeting or a Google event with its own title is a meeting and reads like an event; only
  // anonymous busy time (a bare "Busy" block) stays quiet.
  const meeting = isNamedMeeting(model.kind, model.title)
  const quiet = (model.kind === 'private' || model.kind === 'unavailable') && !meeting
  const style: CSSProperties = isTodo
    ? { background: 'transparent', border: '1px solid transparent', color: done ? 'var(--text-faint)' : 'var(--text-strong)' }
    : dotted
      ? { background: 'transparent', border: '1px solid transparent', color: quiet ? 'var(--text-muted)' : 'var(--text-strong)' }
      : { background: look.bg, border: look.bd, color: look.fg }
  if (model.band) {
    const r = (on: boolean) => (on ? '10px' : '3px')
    style.borderRadius = `${r(model.startsHere)} ${r(model.endsHere)} ${r(model.endsHere)} ${r(model.startsHere)}`
    style.marginInline = `${model.startsHere ? 0 : -5}px ${model.endsHere ? 0 : -5}px`
    // A run reads as one bar: no seam where one day's piece meets the next. With a border on every side
    // each later day drew as an empty outlined box (fullscreen review 2026-11-30).
    if (!model.startsHere) style.borderLeftWidth = 0
    if (!model.endsHere) style.borderRightWidth = 0
  }
  // The dot names the kind, so no chip prints its kind word under the title (an Event never did, owner
  // 2026-12-10; Busy and Pencil followed on 2026-12-14). The tooltip and the accessible name still say it.
  // An Event's dot wears the Space's one calendar accent (LIVE-3387); the rarer kinds keep their own colour.
  // What is left is what a person acts on: an option letter, a clash, an invite, on the same line.
  const meta = [model.option, ...model.flags].filter(Boolean).join(' · ')
  return (
    <button
      type="button"
      className="cal-chip"
      style={style}
      data-kind={model.kind}
      data-dot={dotted || undefined}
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
      {isTodo ? <span className="cal-chip-check" data-done={done || undefined} aria-hidden /> : null}
      {dotted ? <span className="cal-chip-dot" data-hollow={quiet || model.kind === 'pencil' || undefined} style={{ color: model.kind === 'event' || meeting ? 'var(--cal-accent)' : look.dot }} aria-hidden /> : null}
      <span className="cal-chip-text">
        {/* The time leads the title on one line, the way a day is read: when, then what. */}
        <span className="cal-chip-t">
          {model.time ? <span className="cal-chip-time">{model.time}</span> : null}
          {model.title || ' '}
          {meta ? <span className="cal-chip-m"> · {meta}</span> : null}
        </span>
      </span>
      {partner ? <PartnerRing name={partner} /> : null}
    </button>
  )
}
