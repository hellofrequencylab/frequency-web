/**
 * Crediting the finale at the door (FH-031V). Owner ruling 2026-11-30: the Event stop is the finale
 * itself, counted when the host marks the player present. There is no stop for the author to add.
 *
 * The Events side owns attendance. This file asks one question of the finale projection the Trail page
 * already read (lib/hunts/rally-finale.ts): did the host mark this player's own seat at the host Event?
 * Only then does it send `finaleDoorEvidence` through the one claim command (`hunt_claim_apply`) at
 * assurance `event_door`, against the finale mission and its `event` placement that publish bound
 * (lib/hunts/store.ts `bindFinalePlacement`). A player's own check-in is not door evidence, and nothing
 * here can mark anyone present.
 *
 * - Once. The evidence id names the Event and the seat, and the idempotency key is derived from it, so
 *   a second page load replays the first answer instead of writing again.
 * - It runs when the player opens the Trail after the host's mark, so the credit lands on that visit.
 * - Fail quiet: a read that fails, a version with no finale binding, or any refusal from the database
 *   credits nothing and the page shows as before.
 *
 * Dark: answers `disabled` until HUNTS_CLAIMS_ENABLED (which needs HUNTS_ENABLED) is on.
 */
import { createHash } from 'node:crypto'
import { applyClaim } from './apply-claim'
import { db, huntRpc } from './commerce-store'
import { FINALE_MISSION_KEY } from './finale-draft'
import { huntSwitchOn } from './flags'
import { finaleDoorEvidence, type FinaleProjection } from './rally-finale'

type FinaleCreditStep = 'disabled' | 'no_door_mark' | 'unreadable' | 'no_binding' | 'credited' | 'already' | 'refused'

/** The idempotency key for one door mark on one run: the same mark always asks with the same key. */
export function finaleIdempotencyKey(runId: string, evidenceId: string): string {
  return `finale-door:${createHash('sha256').update(`${runId}|${evidenceId}`).digest('hex').slice(0, 40)}`
}

export async function creditFinaleAtDoor(
  run: { runId: string; profileId: string },
  projection: FinaleProjection | null,
): Promise<{ step: FinaleCreditStep }> {
  if (!huntSwitchOn('claims')) return { step: 'disabled' }
  const evidence = projection ? finaleDoorEvidence(projection) : null
  if (!evidence) return { step: 'no_door_mark' }

  const client = db()
  const { data: runRow, error } = await client.from('hunt_runs').select('id, hunt_id, version_id').eq('id', run.runId).eq('subject_profile_id', run.profileId).maybeSingle()
  const found = error ? null : (runRow as { id: string; hunt_id: string; version_id: string } | null)
  if (!found) return { step: 'unreadable' }

  const bound = await client.from('hunt_mission_placements').select('placement_id')
    .eq('version_id', found.version_id).eq('hunt_id', found.hunt_id).eq('mission_key', FINALE_MISSION_KEY).limit(1)
  if (bound.error) return { step: 'unreadable' }
  const placementId = ((bound.data ?? []) as { placement_id: string }[])[0]?.placement_id
  if (!placementId) return { step: 'no_binding' }

  const out = await applyClaim(huntRpc as never, {
    actorId: run.profileId,
    runId: found.id,
    missionKey: FINALE_MISSION_KEY,
    placementId,
    evidenceId: evidence.evidenceId,
    assurance: evidence.assurance,
    idempotencyKey: finaleIdempotencyKey(found.id, evidence.evidenceId),
  })
  if (out.result === 'credited') return { step: out.replayed ? 'already' : 'credited' }
  if (out.result === 'already_credited' || out.result === 'duplicate_evidence') return { step: 'already' }
  return { step: 'refused' }
}
