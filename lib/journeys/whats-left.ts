// THE ONE COUNT (Journey rebuild, 2026-12-15 design handoff "Frequency Journeys", WhatsLeft part).
// Every Journey view shows one progress line that says what is left in the week (or month) the
// member is in: "2 steps left this week, about 15 min", one circle per step. Library, Course and
// Focus must agree, so all three read this one pure function over the same tree
// (lib/journeys/tree.ts buildJourneyTree). Never a percentage, a ring or "2 of 10".
//
// Pure and client-safe: no server imports, so the Focus player can recount after a check-off.

import type { JourneyTree, LeafType } from './tree'

/** One circle on the line: one step of the week, in path order. */
export interface WhatsLeftStep {
  id: string
  title: string
  type: LeafType
  done: boolean
  /** Optional steps still show a circle, but never count toward what is left. */
  required: boolean
}

export interface WhatsLeft {
  /** The week (phase) the count is about, or null when the Journey has no steps. */
  phaseId: string | null
  /** 0-based position of that week in the Journey. */
  phaseIndex: number
  /** Every step of that week, in order (the circles). */
  steps: WhatsLeftStep[]
  /** The step the member is on: the first not-done step of the week, or null when the week is done. */
  currentId: string | null
  /** Required steps of that week not done yet. */
  stepsLeft: number
  /** Minutes of those steps, summed from their estimates; null when none of them has one. */
  minutesLeft: number | null
  /** The week is done (every required step), so the next screen is a finish, not a step. */
  weekDone: boolean
  /** The whole Journey is done. */
  journeyDone: boolean
}

/**
 * What's left in the week the member is in. The week is the one holding `atLessonId` when given
 * (Focus passes the step on screen), else the first week with a required step still to do, else
 * the last week (everything done).
 */
export function whatsLeft(tree: JourneyTree, atLessonId?: string | null): WhatsLeft {
  const phases = tree.phases
  const empty: WhatsLeft = {
    phaseId: null,
    phaseIndex: 0,
    steps: [],
    currentId: null,
    stepsLeft: 0,
    minutesLeft: null,
    weekDone: false,
    journeyDone: tree.complete,
  }
  if (phases.length === 0) return empty

  const lessonsOf = (i: number) => phases[i].modules.flatMap((m) => m.lessons)
  let index = -1
  if (atLessonId) index = phases.findIndex((_, i) => lessonsOf(i).some((l) => l.id === atLessonId))
  if (index < 0) index = phases.findIndex((_, i) => lessonsOf(i).some((l) => l.required && !l.done))
  if (index < 0) index = phases.length - 1

  const lessons = lessonsOf(index)
  const left = lessons.filter((l) => l.required && !l.done)
  const timed = left.filter((l) => typeof l.estMinutes === 'number' && l.estMinutes > 0)
  return {
    phaseId: phases[index].id,
    phaseIndex: index,
    steps: lessons.map((l) => ({ id: l.id, title: l.title, type: l.type, done: l.done, required: l.required })),
    currentId: lessons.find((l) => !l.done)?.id ?? null,
    stepsLeft: left.length,
    minutesLeft: timed.length ? timed.reduce((n, l) => n + (l.estMinutes ?? 0), 0) : null,
    weekDone: lessons.some((l) => l.required) && left.length === 0,
    journeyDone: tree.complete,
  }
}

/** "2 steps left this week, about 15 min" / "1 step left this month" / "Week done". The words
 *  the line shows; `short` gives the phone PlaceBar form ("2 left"). */
export function whatsLeftLine(
  w: WhatsLeft,
  unit: 'week' | 'month',
  opts: { short?: boolean } = {},
): string {
  if (w.journeyDone) return 'Journey done'
  if (w.weekDone) return unit === 'month' ? 'Month done' : 'Week done'
  if (opts.short) return `${w.stepsLeft} left`
  const steps = `${w.stepsLeft} ${w.stepsLeft === 1 ? 'step' : 'steps'} left this ${unit}`
  return w.minutesLeft ? `${steps}, about ${w.minutesLeft} min` : steps
}

/** Over this many steps the circles drop out and only the words stay (12 on desktop, 7 on a phone). */
export const WHATS_LEFT_MAX_CIRCLES = { desktop: 12, phone: 7 } as const
