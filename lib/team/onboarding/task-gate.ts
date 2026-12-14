import 'server-only'
import { TEAM_ONBOARDING_CATEGORY } from './contract'
import { readTaskSettings } from './lesson-task'
import { hasProof, runProof } from './proofs'
import { loadTaskPerson } from './task-context'

// TEAM ONBOARDING, the check-off gate. The Journey engine's own complete action asks this before it records a
// lesson, so there is one way to tick a task and no way around its proof: an Auto task with a proof passes
// only when the proof does. A Self task, a Quiz, an Auto task with no proof yet, and every lesson that is not
// an onboarding task pass straight through.

/** Null when the lesson may be checked off; otherwise the plain sentence that says what is not there yet. */
export async function taskCheckBlock(plan: { category?: string | null }, item: { settings?: unknown } | undefined, who: { id: string; handle: string | null }): Promise<string | null> {
  if (plan.category !== TEAM_ONBOARDING_CATEGORY) return null
  const task = readTaskSettings(item?.settings)
  if (!task || task.check !== 'auto' || !task.proof || !hasProof(task.proof)) return null
  const person = await loadTaskPerson(who.id, who.handle)
  const result = await runProof(task.proof, who.id, person.sandboxSpaceId)
  return result.ok ? null : (result.missing ?? 'Not there yet.')
}
