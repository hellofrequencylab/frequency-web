// The dates a course sales page says, read from its Run on the calendar (SCAN-1377). The Business of Community page
// used to type "Starts Thursday, January 7" by hand, which kept saying so after the run began. The sessions come from
// lib/courses/course-context.ts (upcoming, published, uncancelled, in order), so a run that has started has fewer
// sessions ahead than it has weeks. PURE.

import type { RunSession } from './course-context'
import { HOME_TZ } from '@/lib/time/home-zone'

export interface RunDate {
  /** Three-letter month, upper case: "JAN". */
  month: string
  /** Day of the month: "7". */
  day: string
}

export interface RunCopy {
  /** The hero pill's second half: "Starts Thursday, January 7", "Next meeting Thursday, January 14", or the
   *  self-paced line when nothing is on the calendar. */
  starts: string
  /** "Thursdays, January 7 to 28", or null when there is no run ahead. */
  range: string | null
  /** The run card's title: "The January Run", or "The next Run". */
  title: string
  /** One per session ahead, in order; empty when none. */
  dates: RunDate[]
  /** True when the run has already begun (fewer sessions ahead than its weeks). */
  underway: boolean
}


function parts(iso: string, timeZone: string) {
  const d = new Date(iso)
  const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { timeZone, ...o }).format(d)
  return { weekday: f({ weekday: 'long' }), month: f({ month: 'long' }), day: f({ day: 'numeric' }) }
}

/** The copy for a run of `weeks` sessions, from the sessions still ahead. Total: bad dates read as no run. */
export function runCopy(sessions: readonly RunSession[], weeks: number): RunCopy {
  // A second run already on the calendar is not this one: only the next `weeks` sessions count.
  const ahead = sessions.filter((s) => Number.isFinite(Date.parse(s.startsAt))).slice(0, weeks)
  if (ahead.length === 0) {
    return { starts: 'Start week 1 on your own · Next live dates soon', range: null, title: 'The next Run', dates: [], underway: false }
  }
  const tz = (s: RunSession) => s.timeZone || HOME_TZ
  const first = parts(ahead[0]!.startsAt, tz(ahead[0]!))
  const last = parts(ahead[ahead.length - 1]!.startsAt, tz(ahead[ahead.length - 1]!))
  const underway = ahead.length < weeks
  const end = last.month === first.month ? last.day : `${last.month} ${last.day}`
  return {
    starts: underway ? `Next meeting ${first.weekday}, ${first.month} ${first.day}` : `Starts ${first.weekday}, ${first.month} ${first.day}`,
    range: underway ? `${first.weekday}s, now to ${last.month} ${last.day}` : `${first.weekday}s, ${first.month} ${first.day} to ${end}`,
    title: `The ${first.month} Run`,
    dates: ahead.map((s) => {
      const p = parts(s.startsAt, tz(s))
      return { month: p.month.slice(0, 3).toUpperCase(), day: p.day }
    }),
    underway,
  }
}
