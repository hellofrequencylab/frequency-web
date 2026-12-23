import type { MemberJourneyProgress } from './progress'

/** Progress is already ordered by recency. Prefer a step the member can actually open. */
export function libraryResume(journeys: readonly MemberJourneyProgress[]) {
  const unfinished = journeys.filter((j) => !j.complete || j.ongoing)
  return unfinished.find((j) => j.nextLesson && !j.opensAt) ?? unfinished[0] ?? null
}

export function libraryDestination(journey: MemberJourneyProgress) {
  if (journey.complete && !journey.ongoing) {
    return { href: `/journeys/${journey.slug}/learn`, label: 'Revisit' }
  }
  if (journey.opensAt || !journey.nextLesson) {
    return { href: `/journeys/${journey.slug}/learn`, label: 'Course home' }
  }
  // A completed step can round to zero percent on a long Journey.
  const started = (journey.stepsDone ?? 0) > 0 || journey.percent > 0
  return { href: journey.nextLesson.href, label: started ? 'Continue' : 'Start' }
}
