/**
 * Marking a run finished (FH-050). Until this file, nothing ever set a run to `completed`: the Trail
 * page worked out "You finished" from the graph on every load and the run row stayed `active`, so a
 * reward that needs a finished run, the finale and the sponsor milestone could never be reached.
 *
 * `finishRunIfDone(runId)` reads the run's own edition and its credited stops, asks the same
 * evaluator the claim door uses, and when the finish rule is met moves the run from `active` to
 * `completed`, once.
 *
 * - Once only. The write is conditional on `state = 'active'`, so of two callers one writes and the
 *   other is answered `already`. Only the writer records the audit row and settles the sponsor.
 * - Fail shut. A run that cannot be read whole, an edition that cannot be loaded or a graph that does
 *   not validate finishes nothing. The next credit or page load asks again.
 * - A run is judged on the edition it started, including a replaced one inside its grace (FH-044S).
 * - A sponsor milestone reached and not frozen before the Trail ends is owed nothing, so the writer
 *   asks `settleSponsorMilestone` straight away as well as leaving it to the cron (FH-047T). That
 *   call answers `switch_off` until commerce is on, and its failure never undoes the finish.
 * - FH-031V: on a Trail with a finale, the writer queues the finale notice (lib/hunts/finale-notice.ts),
 *   once. Its failure is logged and never undoes the finish.
 *
 * Dark: answers `disabled` until HUNTS_CLAIMS_ENABLED (which needs HUNTS_ENABLED) is on.
 */
import { db } from './commerce-store'
import { huntSwitchOn } from './flags'
import { queueFinaleNotice } from './finale-notice'
import { evaluate, validateGraph } from './graph'
import { loadEditionTrail } from './run-store'
import { settleSponsorMilestone } from './sponsor-settlement'

type FinishStep = 'disabled' | 'not_found' | 'already' | 'not_active' | 'unreadable' | 'not_finished' | 'finished'

export async function finishRunIfDone(runId: string, now: Date = new Date()): Promise<{ step: FinishStep }> {
  if (!huntSwitchOn('claims')) return { step: 'disabled' }
  const client = db()
  const { data, error } = await client.from('hunt_runs').select('id, hunt_id, version_id, state, subject_profile_id').eq('id', runId).maybeSingle()
  if (error) return { step: 'unreadable' }
  const run = data as { id: string; hunt_id: string; version_id: string; state: string; subject_profile_id?: string | null } | null
  if (!run) return { step: 'not_found' }
  if (run.state === 'completed') return { step: 'already' }
  if (run.state !== 'active') return { step: 'not_active' }

  const [trail, progress] = await Promise.all([
    loadEditionTrail(run.hunt_id, run.version_id),
    client.from('hunt_progress').select('mission_key, accepted_at', { count: 'exact' }).eq('run_id', run.id).eq('disposition', 'credited'),
  ])
  const rows = progress.error ? null : (progress.data as { mission_key: unknown; accepted_at?: unknown }[] | null)
  if (!trail || !validateGraph(trail.graph).ok || !rows || progress.count !== rows.length
    || rows.some((row) => typeof row.mission_key !== 'string')) return { step: 'unreadable' }

  const credits = rows.map((row) => ({ mission_key: row.mission_key as string, ...(typeof row.accepted_at === 'string' ? { at: row.accepted_at } : {}) }))
  if (!evaluate(trail.graph, credits, now.getTime()).finished) return { step: 'not_finished' }

  const completedAt = now.toISOString()
  const wrote = await client.from('hunt_runs').update({ state: 'completed', completed_at: completedAt, last_activity_at: completedAt })
    .eq('id', run.id).eq('state', 'active').select('id')
  if (wrote.error) return { step: 'unreadable' }
  if (((wrote.data as unknown[] | null) ?? []).length === 0) return { step: 'already' }

  const audit = await client.from('hunt_audit').insert({
    hunt_id: run.hunt_id, run_id: run.id, action: 'run_completed', target_kind: 'run', target_id: run.id,
    after_state: { state: 'completed', completed_at: completedAt, version_id: run.version_id },
  })
  if (audit.error) console.error('[hunts] run finished, audit row not written', { runId: run.id, message: audit.error.message })
  // FH-031V: a Trail that ends at an Event tells its finisher once, in app and by email (the outbox).
  try {
    await queueFinaleNotice(client, { huntId: run.hunt_id, runId: run.id, versionId: run.version_id, profileId: run.subject_profile_id ?? null })
  } catch (cause) {
    console.error('[hunts] run finished, finale notice not queued', { runId: run.id, cause })
  }
  try {
    await settleSponsorMilestone(run.hunt_id, now.getTime())
  } catch (cause) {
    console.error('[hunts] run finished, sponsor milestone not settled', { runId: run.id, cause })
  }
  return { step: 'finished' }
}
