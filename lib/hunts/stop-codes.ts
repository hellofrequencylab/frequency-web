/**
 * The codes an organiser prints and puts up (LIVE-4740). Publishing gives every stop of a Trail a live
 * placement with a short code (lib/hunts/store.ts `bindStopPlacements`); this reads them back in walking
 * order for the one person who may post them. The finale has no sign: its host Event checks people in.
 */
import { db } from './commerce-store'
import { authorizeHuntAction, type Actor } from './store'

export type StopCode = { stop: number; place: string; code: string }

/** The live edition's stop codes, or null when the Trail is missing, not live, or not the actor's to run. */
export async function loadStopCodes(huntId: string, actor: Actor): Promise<StopCode[] | null> {
  const hunt = await authorizeHuntAction(huntId, actor, 'manage_placement')
  if (!hunt?.currentVersionId) return null
  const [bound, live, missions] = await Promise.all([
    db().from('hunt_mission_placements').select('mission_key, placement_id').eq('hunt_id', hunt.id).eq('version_id', hunt.currentVersionId),
    db().from('hunt_placements').select('id, slug, medium').eq('hunt_id', hunt.id).is('revoked_at', null),
    db().from('hunt_missions').select('mission_key, title').eq('hunt_id', hunt.id).eq('version_id', hunt.currentVersionId),
  ])
  const failed = bound.error ?? live.error ?? missions.error
  if (failed) throw new Error(`stop codes read failed: ${failed.message}`)

  const codes = new Map(((live.data ?? []) as { id: string; slug: string; medium: string }[]).filter((p) => p.medium !== 'event').map((p) => [p.id, p.slug]))
  const places = new Map(((missions.data ?? []) as { mission_key: string; title: string }[]).map((m) => [m.mission_key, m.title]))
  return ((bound.data ?? []) as { mission_key: string; placement_id: string }[])
    .flatMap((b) => {
      const stop = Number(/^stop-(\d+)$/.exec(b.mission_key)?.[1])
      const code = codes.get(b.placement_id)
      return stop && code ? [{ stop, place: places.get(b.mission_key) ?? `Stop ${stop}`, code }] : []
    })
    .sort((a, b) => a.stop - b.stop)
}
