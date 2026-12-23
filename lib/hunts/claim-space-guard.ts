/**
 * The app's guard around the claim command for a venue Space that is not active.
 *
 * Owner decision, 21 December 2026: a suspended or archived Space takes no visit. With migration
 * 20270402120100 installed the claim command (`hunt_claim_apply`) decides that itself: it reads the Space
 * row FOR SHARE inside the claim transaction, so a suspension and a visit take turns. That is the fix.
 * This file is what holds while that migration is NOT installed, and it is harmless when it is.
 *
 * WHAT IT DOES, in one request:
 *   1. Reads the venue Space of the placement and refuses the visit when it is not active. The command
 *      is not called and nothing is written.
 *   2. Calls the command.
 *   3. When the command credited the visit, reads the Space again. Still active: done.
 *   4. Not active any more: asks the command which rule it runs, by sending the same visit once more
 *      under a throwaway key. The command with 20270402120100 answers `venue_not_active` with
 *      `why: space_inactive`. It read the Space under its own lock when it credited, so the credit came
 *      first and is kept ("a visit confirmed before the suspension is kept"). The older command answers
 *      `already_credited`. Neither answer writes a row.
 *   5. Older command: the credit is VOIDED in this request and the member reads "closed". The progress
 *      row is removed, the claim is kept as `reversed` with the reason, a compensation row and an audit
 *      row (`claim_voided`) record it, the claim's undelivered outbox event is dropped and its stored
 *      answer is removed, so the same code confirms the stop again once the Space is active.
 *
 * WHAT REMAINS WITHOUT THE MIGRATION (no lock exists outside the database, so these cannot be closed
 * here; each is shown on real PostgreSQL in test/local-db/hunts_fallback_suspension_guard.py):
 *   a. A visit credited an instant BEFORE the suspension is voided too, when the suspension lands
 *      between the credit and the second read. The two orders cannot be told apart from outside the
 *      transaction, so the guard fails closed: the member loses a visit that was valid by milliseconds.
 *   b. A suspension lifted again between the two reads is never seen. That visit stands.
 *   c. The void is several writes, not one transaction. Between the credit and the void (milliseconds)
 *      another device of the same member can read the credit: a finish or a reward decided in that gap
 *      stands on a credit that is then voided. A request that dies after the command and before the
 *      void leaves the credit in place. A void cut short after its first write leaves the stop without
 *      a credit and the old claim still `accepted`, which blocks a later scan of that same code
 *      (`duplicate_evidence`) until staff credit the stop by hand.
 *   d. The same holds for any answer of step 4 that is neither of the two above (the Hunt ended, the
 *      partner left, the Space was reinstated in that instant): the guard voids.
 *   e. When a read of the Space fails before the command, the visit is refused as unavailable. When it
 *      fails after a credit, it is read once more; if that fails too the credit stands and is logged.
 * None of a to e exists once 20270402120100 is installed: step 4 then keeps the credit, and the
 * command's own lock is the authority.
 *
 * This file imports no admin client: the caller passes the one it already holds, after it has checked
 * the actor (lib/hunts/claim-store.ts, lib/hunts/team-store.ts).
 */
import { createHash } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'

type Rpc = (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>

type GuardScope = Readonly<{
  huntId: string
  versionId: string
  runId: string
  missionKey: string
  placementId: string
  /** The assurance the real claim carries, so the question in step 4 reaches the same line of the command. */
  assurance: string
}>

type ClaimAnswer = { result: string; claimId?: string; replayed: boolean }

type GuardedClaim<T> =
  /** The command's own answer. */
  | { step: 'answered'; out: T }
  /** The venue Space was not active before the command: nothing was called or written. */
  | { step: 'refused' }
  /** The command credited the visit after the Space stopped being active, and the credit was voided. */
  | { step: 'voided' }
  /** The venue or its Space could not be read before the command: nothing was called or written. */
  | { step: 'unreadable' }

/** The venue Space bound to this placement on this version: an id, null when it has none, undefined when the read failed. */
async function venueOf(client: SupabaseClient, scope: GuardScope): Promise<string | null | undefined> {
  const { data, error } = await client.from('hunt_mission_placements').select('venue_space_id')
    .eq('version_id', scope.versionId).eq('mission_key', scope.missionKey).eq('placement_id', scope.placementId)
  if (error || !Array.isArray(data)) return undefined
  // No binding row: the command refuses the placement on its own (`placement_not_valid`).
  const venue = (data[0] as { venue_space_id?: unknown } | undefined)?.venue_space_id
  return typeof venue === 'string' && venue !== '' ? venue : null
}

/** Is this Space active right now? Null when the read failed or the row is not a Space row. A missing row is not judged, like the command. */
async function spaceActiveNow(client: SupabaseClient, spaceId: string): Promise<boolean | null> {
  const { data, error } = await client.from('spaces').select('id, status').eq('id', spaceId).maybeSingle()
  if (error) return null
  if (!data) return true
  const status = (data as { status?: unknown }).status
  return typeof status === 'string' ? status === 'active' : null
}

/**
 * Step 4. Does the installed claim command read the Space itself (20270402120100)? Asked only after
 * the Space was read as not active, by sending the visit again under a throwaway key: both commands
 * answer before they write anything. Anything but the newer command's exact answer is "no".
 */
async function commandReadsSpace(client: SupabaseClient, rpc: Rpc, scope: GuardScope, claimId: string): Promise<boolean> {
  const { data: run, error } = await client.from('hunt_runs').select('subject_profile_id').eq('id', scope.runId).maybeSingle()
  const subject = error ? null : (run as { subject_profile_id?: unknown } | null)?.subject_profile_id
  if (typeof subject !== 'string') return false
  const asked = await rpc('hunt_claim_apply', {
    p_actor: subject,
    p_run_id: scope.runId,
    p_mission_key: scope.missionKey,
    p_placement_id: scope.placementId,
    p_evidence_id: `space-rule:${claimId}`,
    p_assurance: scope.assurance,
    p_idempotency_key: `space-rule:${claimId}`,
    p_request_hash: createHash('sha256').update(`space-rule:${claimId}`).digest('hex'),
    p_expected_progress_count: null,
  })
  if (asked.error) return false
  const answer = asked.data as { result?: unknown; why?: unknown } | null
  return answer?.result === 'venue_not_active' && answer.why === 'space_inactive'
}

/**
 * Step 5. Undo one credit the older command gave after the Space stopped being active. The first write
 * is the one that matters (the credit is gone) and it only lands on the credit this request earned.
 * False when that write did not land: the credit then stands, and the caller says so.
 */
async function voidCredit(client: SupabaseClient, scope: GuardScope, claimId: string, venue: string): Promise<boolean> {
  const gone = await client.from('hunt_progress').delete()
    .eq('run_id', scope.runId).eq('mission_key', scope.missionKey).eq('credited_claim_id', claimId).eq('disposition', 'credited')
    .select('run_id')
  if (gone.error || ((gone.data as unknown[] | null) ?? []).length !== 1) return false

  const reason = 'The venue Space stopped being active while this visit was being confirmed.'
  const steps: [string, PromiseLike<{ error: { message: string } | null }>][] = [
    // The evidence id is freed so the same code can confirm the stop once the Space is active again.
    ['claim', client.from('hunt_claims').update({ state: 'reversed', reason: 'venue_space_inactive', evidence_id: `void:${claimId}` }).eq('id', claimId).eq('state', 'accepted')],
    ['compensation', client.from('hunt_compensations').insert({ hunt_id: scope.huntId, run_id: scope.runId, claim_id: claimId, reason })],
    ['outbox', client.from('hunt_outbox').delete().eq('consumer', 'projection').eq('event_id', `claim-${claimId}`).eq('status', 'pending')],
    // The stored answer says "credited"; left in place, a retry of the same key would replay it.
    ['command key', client.from('hunt_command_keys').delete().eq('action', 'claim_apply').eq('hunt_id', scope.huntId).eq('response_ref->>claim_id', claimId)],
    ['audit', client.from('hunt_audit').insert({
      hunt_id: scope.huntId, run_id: scope.runId, action: 'claim_voided', target_kind: 'claim', target_id: claimId,
      after_state: { mission_key: scope.missionKey, placement_id: scope.placementId, venue_space_id: venue, reason: 'venue_space_inactive' },
    })],
  ]
  for (const [name, step] of steps) {
    const { error } = await step
    if (error) console.error('[hunts] a visit at an inactive Space was voided, but one follow-up write failed', { step: name, claimId, message: error.message })
  }
  return true
}

/**
 * Run one claim command with the venue Space checked before and after. `call` is the command itself
 * (lib/hunts/apply-claim.ts or the team command) and is invoked at most once.
 */
export async function claimAtActiveSpace<T extends ClaimAnswer>(client: SupabaseClient, rpc: Rpc, scope: GuardScope, call: () => Promise<T>): Promise<GuardedClaim<T>> {
  const venue = await venueOf(client, scope)
  if (venue === undefined) return { step: 'unreadable' }
  if (venue === null) return { step: 'answered', out: await call() }

  const before = await spaceActiveNow(client, venue)
  if (before === null) return { step: 'unreadable' }
  if (!before) return { step: 'refused' }

  const out = await call()
  // A replay is the stored answer of an earlier request, which ran this guard itself.
  if (out.result !== 'credited' || out.replayed || !out.claimId) return { step: 'answered', out }

  const after = (await spaceActiveNow(client, venue)) ?? (await spaceActiveNow(client, venue))
  if (after === null) {
    console.error('[hunts] a visit was credited and its venue Space could not be read afterwards; the credit stands', { claimId: out.claimId })
    return { step: 'answered', out }
  }
  if (after) return { step: 'answered', out }
  if (await commandReadsSpace(client, rpc, scope, out.claimId)) return { step: 'answered', out }

  if (await voidCredit(client, scope, out.claimId, venue)) return { step: 'voided' }
  console.error('[hunts] a visit was credited after its venue Space stopped being active and could not be voided; the credit stands', { claimId: out.claimId })
  return { step: 'answered', out }
}
