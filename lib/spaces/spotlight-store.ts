import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { briefError, log } from '@/lib/log'

/** Only the fields a writer owns. A `null` layout or look deletes it. */
export interface SpaceSpotlightPatch {
  published?: boolean
  layout?: unknown
  look?: string | null
}

/** `unavailable` is the one state a caller may answer with the older write: the function is not in this
 *  database yet. Any other failure is `failed`, so a refused save is never repeated by a wider one.
 *  `refused` is the database saying the actor holds no managing seat on the Space at the moment of the write. */
type SpaceSpotlightMerge = { status: 'written'; wasPublished: boolean } | { status: 'unavailable' } | { status: 'failed' } | { status: 'refused' }

type RpcAnswer = { data: unknown; error: { code?: string; message: string } | null }
type Rpc = (fn: string, args: Record<string, unknown>) => Promise<RpcAnswer>

/** One answer, read. `unavailable` only when the database says the function is not installed. */
function readMerge(fn: string, spaceId: string, { data, error }: RpcAnswer): SpaceSpotlightMerge {
  if (error) {
    const missing = error.code === 'PGRST202' || error.code === '42883'
    log.warn(missing ? 'space_spotlight_merge_unavailable' : 'space_spotlight_merge_failed', { spaceId, fn, message: error.message })
    return { status: missing ? 'unavailable' : 'failed' }
  }
  // Null is the database's refusal: no such Space, or (merge_active_space_spotlight) a Space that is not active.
  if (!data || typeof data !== 'object') return { status: 'failed' }
  // merge_seated_space_spotlight only: the seat ended between the gate and the write.
  if ((data as { refused?: unknown }).refused !== undefined) return { status: 'refused' }
  return { status: 'written', wasPublished: (data as { was_published?: unknown }).was_published === true }
}

// authz-delegated: the one caller, the Spotlight console save (app/(main)/spaces/[slug]/manage/spotlight/actions.ts),
// gates on resolveSpaceManageAccess(...).canManage before it calls, and the function writes one Space's own row.
/** Merge a patch into `preferences.spotlight` under the row lock, so two tabs saving different fields both keep
 *  their change. Three functions, asked narrowest first, each only while the one before it is not installed:
 *  merge_seated_space_spotlight (migration 20270402050200) reads the Space's status AND the actor's seat under the
 *  lock, so a seat removed after the gate is refused; merge_active_space_spotlight (20270402050100) reads the status
 *  only; merge_space_spotlight (20270402050000) reads neither. A refusal is never sent on to a wider one.
 *  `actorId` is the profile the server resolved from the session, never a value from the browser. */
export async function mergeSpaceSpotlight(spaceId: string, patch: SpaceSpotlightPatch, actorId: string): Promise<SpaceSpotlightMerge> {
  try {
    const db = createAdminClient() as unknown as { rpc: Rpc }
    const args = { p_space_id: spaceId, p_patch: patch }
    const seated = readMerge('merge_seated_space_spotlight', spaceId, await db.rpc('merge_seated_space_spotlight', { p_actor: actorId, ...args }))
    if (seated.status !== 'unavailable') return seated
    const active = readMerge('merge_active_space_spotlight', spaceId, await db.rpc('merge_active_space_spotlight', args))
    if (active.status !== 'unavailable') return active
    return readMerge('merge_space_spotlight', spaceId, await db.rpc('merge_space_spotlight', args))
  } catch (err) {
    log.warn('space_spotlight_merge_failed', { spaceId, message: briefError(err) })
    return { status: 'failed' }
  }
}
