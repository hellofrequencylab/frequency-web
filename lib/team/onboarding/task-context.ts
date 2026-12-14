import 'server-only'
import { getSpaceBySlug } from '@/lib/spaces/store'
import { getPlan } from '@/lib/journey-plans'
import { readTaskSettings, type TaskSettings } from './lesson-task'

// TEAM ONBOARDING, what the lesson view needs to draw task cards: each lesson's task and the teammate the
// links are filled for. Server-only reads, called only for a Journey in the Team Onboarding category, so no
// other Journey pays for them.

/** The tasks on a track's lessons, keyed by lesson (item) id. A lesson with no task is simply absent. */
export async function loadLessonTasks(slug: string): Promise<Record<string, TaskSettings>> {
  const loaded = await getPlan(slug)
  const out: Record<string, TaskSettings> = {}
  for (const item of loaded?.items ?? []) {
    const task = readTaskSettings(item.settings)
    if (task) out[item.id] = task
  }
  return out
}

/**
 * The teammate's sandbox Space, or nulls. It is found by the contract's two fixed facts, its slug
 * (`sandbox-<handle>`) and its owner, so this works before and after the is_sandbox marker reaches the
 * database and can never resolve to a Space the person does not own.
 */
export async function loadTaskPerson(profileId: string, handle: string | null): Promise<{ handle: string | null; sandboxSlug: string | null; sandboxSpaceId: string | null }> {
  if (!handle) return { handle: null, sandboxSlug: null, sandboxSpaceId: null }
  const space = await getSpaceBySlug(`sandbox-${handle}`)
  const mine = space && space.ownerProfileId === profileId ? space : null
  return { handle, sandboxSlug: mine?.slug ?? null, sandboxSpaceId: mine?.id ?? null }
}
