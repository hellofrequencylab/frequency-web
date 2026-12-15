// Step order (JRN-044, owner 2026-12-15): "I want users to be able to bounce around onboarding lessons
// without finishing each in order. Hosts should be able to set a strict order or not. For the employee
// onboarding / training, make sure users can skip around freely."
//
// One switch per Journey, the existing journey_plans.sequential column (default false):
//   • free     (default) → any step in an opened week can be opened and checked off, in any order.
//   • in_order (host on) → a step opens once every required step before it is done.
// A team onboarding track is ALWAYS free, whatever the column says, and its weeks never wait on a date
// (teamTrackOpensAll): a new teammate moves through training at their own pace.
//
// The week drip (lib/journeys/schedule) is a separate, date-based lock and is unchanged elsewhere.
// Client-safe: pure functions over the tree, read by the pages, the Focus view and the check-off action.

import type { JourneyTree } from '@/lib/journeys/tree'
import { TEAM_ONBOARDING_CATEGORY } from '@/lib/team/onboarding/contract'

export type StepOrder = 'free' | 'in_order'

interface PlanOrderFacts {
  sequential?: boolean | null
  category?: string | null
}

/** Team onboarding tracks skip the week drip and the strict order: training at the teammate's own pace. */
export function teamTrackOpensAll(plan: PlanOrderFacts): boolean {
  return plan.category === TEAM_ONBOARDING_CATEGORY
}

/** The Journey's step order. Team onboarding is always free. */
export function stepOrderOf(plan: PlanOrderFacts): StepOrder {
  if (teamTrackOpensAll(plan)) return 'free'
  return plan.sequential ? 'in_order' : 'free'
}

/** In strict order, the steps a learner cannot open yet (never one already done), each mapped to the step it opens after (the
 *  first required step still to do). Empty in free order, and empty once nothing required is left. */
export function orderWaitingOn(tree: JourneyTree, order: StepOrder): Map<string, string> {
  const waiting = new Map<string, string>()
  if (order !== 'in_order') return waiting
  let blocker: string | null = null
  for (const phase of tree.phases)
    for (const mod of phase.modules)
      for (const lesson of mod.lessons) {
        if (blocker) {
          // A step already done stays open (it was done before the host turned the order on).
          if (!lesson.done) waiting.set(lesson.id, blocker)
          continue
        }
        if (lesson.required && !lesson.done) blocker = lesson.id
      }
  return waiting
}
