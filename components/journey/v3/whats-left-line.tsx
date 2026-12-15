import type { WhatsLeft } from '@/lib/journeys/whats-left'
import { whatsLeftLine } from '@/lib/journeys/whats-left'
import { formatDateWeekday } from '@/lib/format-date'
import { HOME_TZ } from '@/lib/time/zone'

// THE WHAT'S-LEFT LINE on Course and Library (design part WhatsLeft, 2026-12-15 "Frequency Journeys").
// The one progress mark on a Journey view: one circle for each step of the week the member is in
// (filled = done, the orb = where you are, an outline = to come), then the words. The count is
// lib/journeys/whats-left.ts and nothing else, so Library, Course and Focus always agree. Never a
// percentage, a ring or "2 of 10" beside it.
//
// Over 12 steps the circles drop and the words stay; from 8 up they carry `many`, which the sheet
// hides on a phone (app/themes/frequency/members-journey.css). Server component, no client JS.

const MAX_CIRCLES = 12
const MANY_FROM = 8

/** "Mon, Jan 11": the day a week opens, in the member-facing form the path uses. */
export function opensDay(iso: string): string {
  return formatDateWeekday(iso, HOME_TZ)
}

export function WhatsLeftLine({
  left,
  unit,
  single = false,
  opensAt = null,
  className,
}: {
  left: WhatsLeft
  unit: 'week' | 'month'
  /** A Journey of one week: "9 steps left", with no "this week" after it. */
  single?: boolean
  /** The day the week holding the next step opens, when it has not opened yet. */
  opensAt?: string | null
  className?: string
}) {
  const cls = className ? `jy-left ${className}` : 'jy-left'
  const unitWord = unit === 'month' ? 'Month' : 'Week'
  if (opensAt) {
    // Caught up: everything open is done and the next week has a date. Say the date, not a count.
    return <span className={cls}>{`${unitWord} ${left.phaseIndex + 1} opens ${opensDay(opensAt)}`}</span>
  }

  const line = whatsLeftLine(left, unit)
  const words = single ? line.replace(` this ${unit}`, '') : line
  // "2 steps left": the word "steps" sits in its own span so a phone card can shorten to "2 left".
  const m = /^(\d+ )(steps? )(.*)$/.exec(words)
  const showDots = left.steps.length > 0 && left.steps.length <= MAX_CIRCLES
  return (
    <span className={cls}>
      {showDots && (
        <span className={left.steps.length >= MANY_FROM ? 'dots many' : 'dots'} aria-hidden="true">
          {left.steps.map((s) => (
            <i key={s.id} className={s.done ? 'd' : s.id === left.currentId ? 'n' : undefined} />
          ))}
        </span>
      )}
      <span className="tx">
        {m ? (
          <>
            {m[1]}
            <span className="st">{m[2]}</span>
            {m[3]}
          </>
        ) : (
          words
        )}
      </span>
    </span>
  )
}
