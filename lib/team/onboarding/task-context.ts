import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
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
 * The teammate's handle and their sandbox Space, or nulls. The sandbox is found by the contract's two fixed
 * facts, its slug (`sandbox-<handle>`) and its owner, so this read works before and after the is_sandbox
 * marker reaches the database and can never resolve to a Space the person does not own.
 */
export async function loadTaskPerson(profileId: string): Promise<{ handle: string | null; sandboxSlug: string | null; sandboxSpaceId: string | null }> {
  const admin = createAdminClient()
  const { data: profile } = await admin.from('profiles').select('handle').eq('id', profileId).maybeSingle()
  const handle = (profile as { handle: string | null } | null)?.handle ?? null
  if (!handle) return { handle: null, sandboxSlug: null, sandboxSpaceId: null }
  const { data: space } = await admin
    .from('spaces')
    .select('id, slug')
    .eq('slug', `sandbox-${handle}`)
    .eq('owner_profile_id', profileId)
    .maybeSingle()
  const s = space as { id: string; slug: string } | null
  return { handle, sandboxSlug: s?.slug ?? null, sandboxSpaceId: s?.id ?? null }
}
