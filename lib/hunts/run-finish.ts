/**
 * Marking a run finished (FH-050). Until this file, nothing ever set a run to `completed`: the Trail
 * page worked out "You finished" from the graph on every load and the run row stayed `active`, so a
 * reward that needs a finished run, the finale and the sponsor milestone could never be reached.
 *
 * `finishRunIfDone(runId)` reads the run's own edition and its credited stops, asks the same
 * evaluator the claim door uses, and when the finish rule is met moves the run from `active` to
 * `completed`, once.
 *
 * - Once only. The write is the database command `hunt_run_finish` (migration 20270402120000): under
 *   the run lock it moves the run from `active` to `completed` with its audit row, so of two callers one
 *   writes and the other is answered `already`. Only the writer settles the sponsor.
 * - A venue that left is counted out (owner decision, 21 December 2026; lib/hunts/graph/withdrawn.ts).
 *   The published rule is asked first. When only the rule with the closed stops counted out is met, the
 *   command is told which placements were counted out and refuses (`stale_closures`) if that is no
 *   longer the truth, and a credit that landed since refuses too (`stale_progress`). Either way the
 *   facts are reread and the question asked once more: two attempts at most, never a loop.
 * - While that migration is not applied (PostgREST answers PGRST202), the write is the conditional
 *   update it replaces: still once only, without the stale check.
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
import { markClosed } from './closures'
import { db } from './commerce-store'
import { huntSwitchOn } from './flags'
import { queueFinaleNotice } from './finale-notice'
import { evaluate, validateGraph } from './graph'
import { loadClosedPlacements, loadClosedPlacementsBeforeSpaces } from './live-closures'
import { loadEditionTrail } from './run-store'
import { settleSponsorMilestone } from './sponsor-settlement'

type FinishStep = 'disabled' | 'not_found' | 'already' | 'not_active' | 'unreadable' | 'not_finished' | 'finished'

type RunRow = { id: string; hunt_id: string; version_id: string; state: string; subject_profile_id?: string | null }
type Client = ReturnType<typeof db>

/** PostgREST and PostgreSQL's ways of saying the function is not there yet. */
const commandMissing = (error: { code?: string } | null): boolean => error?.code === 'PGRST202' || error?.code === '42883'

/** The write before migration 20270402120000: a conditional update, then the audit row. */
async function finishByUpdate(client: Client, run: RunRow, now: Date): Promise<FinishStep> {
  const completedAt = now.toISOString()
  const wrote = await client.from('hunt_runs').update({ state: 'completed', completed_at: completedAt, last_activity_at: completedAt })
    .eq('id', run.id).eq('state', 'active').select('id')
  if (wrote.error) return 'unreadable'
  if (((wrote.data as unknown[] | null) ?? []).length === 0) return 'already'
  const audit = await client.from('hunt_audit').insert({
    hunt_id: run.hunt_id, run_id: run.id, action: 'run_completed', target_kind: 'run', target_id: run.id,
    after_state: { state: 'completed', completed_at: completedAt, version_id: run.version_id },
  })
  if (audit.error) console.error('[hunts] run finished, audit row not written', { runId: run.id, message: audit.error.message })
  return 'finished'
}

const ANSWERS: Record<string, FinishStep> = { finished: 'finished', already: 'already', run_not_active: 'not_active', run_not_found: 'not_found' }

export async function finishRunIfDone(runId: string, now: Date = new Date()): Promise<{ step: FinishStep }> {
  if (!huntSwitchOn('claims')) return { step: 'disabled' }
  const client = db()
  const { data, error } = await client.from('hunt_runs').select('id, hunt_id, version_id, state, subject_profile_id').eq('id', runId).maybeSingle()
  if (error) return { step: 'unreadable' }
  const run = data as RunRow | null
  if (!run) return { step: 'not_found' }
  if (run.state === 'completed') return { step: 'already' }
  if (run.state !== 'active') return { step: 'not_active' }

  let step: FinishStep = 'unreadable'
  for (let attempt = 0; attempt < 2; attempt++) {
    const [trail, progress, closed] = await Promise.all([
      loadEditionTrail(run.hunt_id, run.version_id),
      client.from('hunt_progress').select('mission_key, accepted_at', { count: 'exact' }).eq('run_id', run.id).eq('disposition', 'credited'),
      loadClosedPlacements(run.hunt_id, run.version_id, now.toISOString()),
    ])
    const rows = progress.error ? null : (progress.data as { mission_key: unknown; accepted_at?: unknown }[] | null)
    if (!trail || !validateGraph(trail.graph).ok || !rows || progress.count !== rows.length
      || rows.some((row) => typeof row.mission_key !== 'string')) return { step: 'unreadable' }

    const credits = rows.map((row) => ({ mission_key: row.mission_key as string, ...(typeof row.accepted_at === 'string' ? { at: row.accepted_at } : {}) }))
    // The published rule first: a finish it grants rests on no closure. Then the same rule with the
    // stops that left counted out, which rests on exactly the closed placements read above.
    const byRule = evaluate(trail.graph, credits, now.getTime()).finished
    if (!byRule && !evaluate(markClosed(trail.graph, closed), credits, now.getTime()).finished) return { step: 'not_finished' }

    let said = await client.rpc('hunt_run_finish', { p_run_id: run.id, p_expected_credited_count: rows.length, p_closed_placements: byRule ? null : closed })
    // Until 20270402120100 is installed the command does not count an inactive Space's placements as
    // closed, so a finish that rests on one reads stale_closures every time. That older command does
    // not mark its answer `counts_spaces`. For it alone, the same finish is sent once more with the
    // closed placements as that command counts them; it still refuses if a partner changed meanwhile.
    const first = said.error ? null : (said.data as { result?: unknown; counts_spaces?: unknown } | null)
    if (!byRule && closed && first?.result === 'stale_closures' && first.counts_spaces !== true) {
      const older = await loadClosedPlacementsBeforeSpaces(run.hunt_id, run.version_id, now.toISOString())
      if (older && older.join() !== closed.join()) {
        said = await client.rpc('hunt_run_finish', { p_run_id: run.id, p_expected_credited_count: rows.length, p_closed_placements: older })
      }
    }
    if (said.error) {
      if (!commandMissing(said.error)) return { step: 'unreadable' }
      step = await finishByUpdate(client, run, now)
      break
    }
    const result = (said.data as { result?: unknown } | null)?.result
    if (result === 'stale_progress' || result === 'stale_closures') continue
    step = (typeof result === 'string' && Object.hasOwn(ANSWERS, result) ? ANSWERS[result] : undefined) ?? 'unreadable'
    break
  }
  if (step !== 'finished') return { step }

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
