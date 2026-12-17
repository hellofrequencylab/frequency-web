import 'server-only'
import { TEAM_ONBOARDING_CATEGORY } from './contract'
import { readTaskSettings } from './lesson-task'
import { hasProof, runProof } from './proofs'
import { loadTaskPerson } from './task-context'

// TEAM ONBOARDING, the check-off gate. The Journey engine's own complete action asks this before it records a
// lesson, so there is one way to tick a study block and no way around its proofs: an Auto block passes only
// when every section with a proof passes, and the first one that does not says what is missing, by section.
// A Self block, a section with no proof yet, and every lesson that is not a study block pass straight through.

/** Null when the lesson may be checked off; otherwise the plain sentence that says what is not there yet. */
export async function taskCheckBlock(plan: { category?: string | null }, item: { settings?: unknown } | undefined, who: { id: string; handle: string | null }): Promise<string | null> {
  if (plan.category !== TEAM_ONBOARDING_CATEGORY) return null
  const task = readTaskSettings(item?.settings)
  if (!task || task.check !== 'auto') return null
  const proven = task.sections.filter((s) => hasProof(s.proof))
  if (!proven.length) return null
  const person = await loadTaskPerson(who.id, who.handle)
  for (const section of proven) {
    const result = await runProof(section.proof!, who.id, person.sandboxSpaceId)
    if (!result.ok) return `${section.title}: ${result.missing ?? 'Not there yet.'}`
  }
  return null
}
