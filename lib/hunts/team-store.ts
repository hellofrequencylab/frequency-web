/**
 * The team door's fact loader (FH-043). Every Hunt table is service role only, so this file is the
 * tenancy wall for team play: each call takes the signed-in profile id the action derived, reads the
 * Hunt, the placement and the caller's own membership fresh, and only then calls the database, which
 * decides again under its own locks (supabase/migrations/20270346082000_hunt_teams_editions.sql).
 *
 *   myTeam(actorId, slug)              the caller's own team on a Trail: its state and size
 *   myTeamPanel(actorId, slug)         the same, plus the team run's stop count, the roster as first names
 *                                      and the caller's own share of each team reward, for the Trail page
 *   shareTeamReward(actorId, runId, reward)   split a granted reward across the team whose run earned it
 *   startTeam / joinMyTeam / lockMyTeam / leaveMyTeam   the roster commands
 *   openTeamClaim(actorId, code, now)  the scan landing: a claim token bound to the team's run and the stop
 *   claimAsTeamMember(actorId, input)  a member credits a stop on the team's run (typed, or a scan with its token)
 *
 * A member reads their own team's roster as first names only (owner ruling 2026-11-18,
 * docs/hunts/ROLE-MATRIX.md). Nothing here returns a surname, a profile id, a handle or anyone's
 * traversal, and nobody outside the team reads the roster at all.
 * Dark: every function answers `disabled` until HUNTS_TEAMS_ENABLED (which needs HUNTS_CLAIMS_ENABLED) is on.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { signingSecret } from '@/lib/signing-secret'
import { createAdminClient } from '@/lib/supabase/admin'
import { loadScanPlacement } from './claim-store'
import { huntSwitchOn } from './flags'
import { evaluate, validateGraph } from './graph'
import { issueClaimToken, verifyClaimToken } from './placement'
import { finishRunIfDone } from './run-finish'
import { markClosed } from './closures'
import { claimAtActiveSpace } from './claim-space-guard'
import { loadClosedPlacements } from './live-closures'
import { loadPublishedTrail } from './run-store'
import { huntRpc, loadUniquePlacementMission } from './staff-store'
import { allocateTeamAward, applyTeamClaim, createTeam, joinTeam, leaveTeam, lockTeam, rosterFirstName, teamAwardUnits, type TeamResult } from './teams'

// eslint-disable-next-line no-restricted-syntax -- the hunt tables are not in the generated types yet (ADR-246 exception)
const db = () => createAdminClient() as unknown as SupabaseClient

// The same proof secret as the solo door (claim-store.ts). A token names its run, so a solo token never
// opens the team run and a team token never opens a member's own run.
const secret = () => signingSecret('hunt-claim-proof', ['HUNTS_PROOF_SECRET'])

type Disabled = { result: 'disabled' }
const OFF: Disabled = { result: 'disabled' }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type MyTeam = {
  teamId: string
  huntId: string
  versionId: string
  name: string
  state: 'forming' | 'locked' | 'disbanded'
  runId: string | null
  captain: boolean
  /** Active members, a count only. */
  size: number
}

/** The caller's active team on one Hunt, read by their own membership row. Null when they are on none. */
async function loadMyTeam(client: SupabaseClient, actorId: string, huntId: string): Promise<MyTeam | null> {
  const { data: mine, error } = await client
    .from('hunt_team_members')
    .select('team_id, role')
    .eq('hunt_id', huntId)
    .eq('profile_id', actorId)
    .is('left_at', null)
    .maybeSingle()
  const m = error ? null : (mine as { team_id: string; role: string } | null)
  if (!m) return null
  const [team, roster] = await Promise.all([
    client.from('hunt_teams').select('id, hunt_id, version_id, name, state, run_id').eq('id', m.team_id).eq('hunt_id', huntId).maybeSingle(),
    client.from('hunt_team_members').select('profile_id', { count: 'exact', head: true }).eq('team_id', m.team_id).is('left_at', null),
  ])
  const t = team.error ? null : (team.data as { id: string; hunt_id: string; version_id: string; name: string; state: MyTeam['state']; run_id: string | null } | null)
  if (!t || roster.error || roster.count === null) return null
  return { teamId: t.id, huntId: t.hunt_id, versionId: t.version_id, name: t.name, state: t.state, runId: t.run_id, captain: m.role === 'captain', size: roster.count }
}

async function liveHunt(client: SupabaseClient, slug: string): Promise<{ id: string; currentVersionId: string } | null> {
  const { data, error } = await client
    .from('hunts')
    .select('id, current_version_id')
    .eq('slug', slug)
    .eq('status', 'live')
    .in('visibility', ['public', 'unlisted'])
    .maybeSingle()
  const h = error ? null : (data as { id: string; current_version_id: string | null } | null)
  return h?.current_version_id ? { id: h.id, currentVersionId: h.current_version_id } : null
}

/** The caller's own team on a Trail. */
export async function myTeam(actorId: string, slug: string): Promise<MyTeam | null> {
  if (!huntSwitchOn('teams')) return null
  const client = db()
  const hunt = await liveHunt(client, slug)
  return hunt ? loadMyTeam(client, actorId, hunt.id) : null
}

type RosterEntry = { firstName: string; captain: boolean; you: boolean }
type MyAward = { title: string; units: number }

/** The team's active members as first names, longest-standing first. Null when a read fails or is cut short. */
async function teamRoster(client: SupabaseClient, teamId: string, actorId: string): Promise<RosterEntry[] | null> {
  const members = await client.from('hunt_team_members').select('profile_id, role, joined_at', { count: 'exact' }).eq('team_id', teamId).is('left_at', null)
  const rows = members.data as { profile_id: string; role: string; joined_at: string }[] | null
  if (members.error || !Array.isArray(rows) || members.count !== rows.length) return null
  const names = await client.from('profiles').select('id, display_name').in('id', rows.map((r) => r.profile_id))
  if (names.error || !Array.isArray(names.data)) return null
  const byId = new Map((names.data as { id: string; display_name: string | null }[]).map((p) => [p.id, p.display_name]))
  return [...rows]
    .sort((a, b) => (a.joined_at < b.joined_at ? -1 : a.joined_at > b.joined_at ? 1 : a.profile_id < b.profile_id ? -1 : 1))
    .map((r) => ({ firstName: rosterFirstName(byId.get(r.profile_id)), captain: r.role === 'captain', you: r.profile_id === actorId }))
}

/** The caller's own units of each reward their team was awarded. Their row only; a failed read is none. */
async function myTeamAwards(client: SupabaseClient, team: Pick<MyTeam, 'teamId' | 'huntId' | 'versionId'>, actorId: string): Promise<MyAward[]> {
  const mine = await client.from('hunt_team_awards').select('award_key, units').eq('team_id', team.teamId).eq('profile_id', actorId)
  const held = mine.error || !Array.isArray(mine.data) ? [] : (mine.data as { award_key: string; units: number }[]).filter((a) => a.units > 0)
  if (held.length === 0) return []
  const rewards = await client.from('hunt_rewards').select('reward_key, title').eq('hunt_id', team.huntId).eq('version_id', team.versionId).in('reward_key', held.map((a) => a.award_key))
  if (rewards.error || !Array.isArray(rewards.data)) return []
  const titles = new Map((rewards.data as { reward_key: string; title: string }[]).map((r) => [r.reward_key, r.title]))
  return held.flatMap((a) => (titles.has(a.award_key) ? [{ title: titles.get(a.award_key) as string, units: a.units }] : []))
}

/**
 * The Trail page's team panel (FH-043S): the caller's own team plus the team run's credited stop count
 * once the roster is locked (null while forming, or when the read is incomplete). FH-043T adds the
 * roster as first names (null when it could not be read whole) and the caller's own team rewards.
 */
export async function myTeamPanel(actorId: string, slug: string): Promise<(MyTeam & { stopsDone: number | null; roster: RosterEntry[] | null; awards: MyAward[] }) | null> {
  const team = await myTeam(actorId, slug)
  if (!team) return null
  const client = db()
  const [progress, roster, awards] = await Promise.all([
    team.state === 'locked' && team.runId ? teamProgress(client, team.runId) : null,
    team.state === 'disbanded' ? null : teamRoster(client, team.teamId, actorId),
    team.state === 'locked' ? myTeamAwards(client, team, actorId) : [],
  ])
  return { ...team, stopsDone: progress ? progress.credits.length : null, roster, awards }
}

type TeamShare = { shared: false } | { shared: true; units: number; mine: number; replayed: boolean }

/**
 * FH-043T: where a team reward lands. Called after `hunt_reward_grant` answered for `runId`; when that
 * run is a locked team's, the reward is split through `hunt_team_award_allocate` by the owner's rule
 * (`teamAwardUnits`). Written once per team and reward: a second call, by any member, reads the first
 * split. A run that is nobody's team run shares nothing, and neither does a caller who is not on the
 * roster (the database answers `not_on_team`).
 */
export async function shareTeamReward(actorId: string, runId: string, reward: { key: string; kind: string }): Promise<TeamShare> {
  if (!huntSwitchOn('teams')) return { shared: false }
  const client = db()
  const { data, error } = await client.from('hunt_teams').select('id, state').eq('run_id', runId).maybeSingle()
  const team = error ? null : (data as { id: string; state: string } | null)
  if (!team || team.state !== 'locked') return { shared: false }
  const roster = await client.from('hunt_team_members').select('profile_id', { count: 'exact', head: true }).eq('team_id', team.id).is('left_at', null)
  if (roster.error || roster.count === null || roster.count < 1) throw new Error('hunt_team_members read failed')
  const units = teamAwardUnits(reward.kind, roster.count)
  const out = await allocateTeamAward(huntRpc(), { actorId, teamId: team.id, awardKey: reward.key, units })
  if (out.result !== 'allocated') return { shared: false }
  return {
    shared: true,
    units: out.shares.reduce((sum, s) => sum + s.units, 0),
    mine: out.shares.find((s) => s.profileId === actorId)?.units ?? 0,
    replayed: out.replayed,
  }
}

/**
 * The scan landing for a team member (FH-043S): a short-lived claim token bound to the TEAM's run and the
 * scanned stop, so the confirm POST credits the team once. Null when the caller is on no locked team for
 * this code's Trail; the landing then falls back to the member's own run.
 */
export async function openTeamClaim(actorId: string, code: string, nowEpoch: number): Promise<{ token: string } | null> {
  if (!huntSwitchOn('teams')) return null
  const placement = await loadScanPlacement({ code })
  if (!placement || placement.revokedAt !== null) return null
  const team = await loadMyTeam(db(), actorId, placement.huntId)
  if (!team || team.state !== 'locked' || !team.runId) return null
  return { token: issueClaimToken({ secret: secret(), scope: { runId: team.runId, placementId: placement.id }, now: nowEpoch }) }
}

export async function startTeam(actorId: string, input: { slug: string; name: string }) {
  if (!huntSwitchOn('teams')) return OFF
  const hunt = await liveHunt(db(), input.slug)
  if (!hunt || !input.name.trim()) return { result: 'hunt_not_live' as const }
  return createTeam(huntRpc(), { actorId, huntId: hunt.id, name: input.name })
}

export async function joinMyTeam(actorId: string, input: { teamId: string; inviteCode: string }): Promise<{ result: TeamResult } | Disabled> {
  if (!huntSwitchOn('teams')) return OFF
  if (!UUID.test(input.teamId) || !input.inviteCode.trim()) return { result: 'bad_invite' }
  return joinTeam(huntRpc(), { actorId, teamId: input.teamId, inviteCode: input.inviteCode })
}

export async function lockMyTeam(actorId: string, teamId: string) {
  if (!huntSwitchOn('teams')) return OFF
  if (!UUID.test(teamId)) return { result: 'not_on_team' as const }
  return lockTeam(huntRpc(), { actorId, teamId })
}

export async function leaveMyTeam(actorId: string, teamId: string) {
  if (!huntSwitchOn('teams')) return OFF
  if (!UUID.test(teamId)) return { result: 'not_on_team' as const }
  return leaveTeam(huntRpc(), { actorId, teamId })
}

/** One complete read of the team run's progress, for a caller already shown to be on its roster. */
async function teamProgress(client: SupabaseClient, runId: string): Promise<{ credits: { mission_key: string }[]; total: number } | null> {
  const progress = await client.from('hunt_progress').select('mission_key, disposition', { count: 'exact' }).eq('run_id', runId)
  const rows = progress.data as { mission_key: unknown; disposition?: unknown }[] | null
  // Neither a failed read nor a response truncated by the API row cap may drop a credit.
  if (progress.error || !Array.isArray(rows) || progress.count !== rows.length || rows.some((r) => typeof r.mission_key !== 'string')) return null
  return { total: rows.length, credits: rows.filter((r) => r.disposition === 'credited').map((r) => ({ mission_key: r.mission_key as string })) }
}

type TeamClaimRefusal = 'bad_token' | 'not_on_team' | 'roster_not_locked' | 'placement_not_found' | 'mission_binding_unavailable' | 'eligibility_unavailable' | 'mission_not_eligible'

/**
 * A team member confirms a stop with the code printed there. The placement binding picks the stop, the
 * caller's own membership picks the team and its run; neither a team id nor a run id is taken from the
 * request. The database then checks the roster again under the team lock. A scan passes the token the
 * landing issued (openTeamClaim); it must name this team's run and this stop, or nothing is asked.
 */
export async function claimAsTeamMember(
  actorId: string,
  input: { slug: string; code: string; idempotencyKey: string; nowEpoch: number; token?: string },
): Promise<{ ok: true; result: TeamResult; replayed: boolean } | { ok: false; reason: TeamClaimRefusal | 'disabled' }> {
  if (!huntSwitchOn('teams')) return { ok: false, reason: 'disabled' }
  const placement = await loadScanPlacement({ code: input.code })
  if (!placement || placement.revokedAt !== null || placement.huntSlug !== input.slug) return { ok: false, reason: 'placement_not_found' }

  const client = db()
  const team = await loadMyTeam(client, actorId, placement.huntId)
  if (!team) return { ok: false, reason: 'not_on_team' }
  if (team.state !== 'locked' || !team.runId) return { ok: false, reason: 'roster_not_locked' }
  if (input.token !== undefined
    && !verifyClaimToken({ secret: secret(), token: input.token, now: input.nowEpoch, expected: { runId: team.runId, placementId: placement.id } })) {
    return { ok: false, reason: 'bad_token' }
  }

  const [trail, missionKey, first, closed] = await Promise.all([
    loadPublishedTrail(input.slug),
    loadUniquePlacementMission(placement.huntId, team.versionId, placement.id),
    teamProgress(client, team.runId),
    loadClosedPlacements(placement.huntId, team.versionId),
  ])
  if (!missionKey) return { ok: false, reason: 'mission_binding_unavailable' }
  if (!trail || trail.huntId !== team.huntId || trail.versionId !== team.versionId || trail.huntState !== 'published'
    || !first || !validateGraph(trail.graph).ok) return { ok: false, reason: 'eligibility_unavailable' }

  // As on the solo door: stops whose place has left are counted out, so they do not lock the stops after them.
  const route = markClosed(trail.graph, closed)
  // Same shape as the solo claim (FH-049T): credits and count from one snapshot, one reread at most.
  let snapshot = first
  for (let attempt = 0; attempt < 2; attempt++) {
    const evaluation = evaluate(route, snapshot.credits, input.nowEpoch * 1000)
    if (evaluation.credited.includes(missionKey)) return { ok: true, result: 'already_credited', replayed: false }
    // As on the solo door: a code at a place already read as closed is answered as closed, with no command.
    if (closed?.includes(placement.id)) return { ok: true, result: 'venue_not_active', replayed: false }
    if (!evaluation.eligible.includes(missionKey)) return { ok: false, reason: 'mission_not_eligible' }
    // As on the solo door: the venue Space is read immediately before the write and again after it, and
    // a credit that landed after a suspension is voided (lib/hunts/claim-space-guard.ts).
    const guarded = await claimAtActiveSpace(client, huntRpc(), { huntId: team.huntId, versionId: team.versionId, runId: team.runId, missionKey, placementId: placement.id, assurance: 'signed_node' },
      () => applyTeamClaim(huntRpc(), {
        actorId,
        teamId: team.teamId,
        runId: team.runId as string,
        missionKey,
        placementId: placement.id,
        evidenceId: `node:${placement.id}`,
        assurance: 'signed_node',
        idempotencyKey: input.idempotencyKey,
        expectedProgressCount: snapshot.total,
      }))
    if (guarded.step === 'unreadable') return { ok: false, reason: 'eligibility_unavailable' }
    if (guarded.step !== 'answered') return { ok: true, result: 'venue_not_active', replayed: false }
    const out = guarded.out
    if (out.result !== 'stale_progress' || attempt === 1) {
      // FH-050: the credit that meets the finish rule finishes the team's run.
      if (out.result === 'credited') await finishRunIfDone(team.runId).catch(() => null)
      return { ok: true, result: out.result, replayed: out.replayed }
    }
    const reread = await teamProgress(client, team.runId)
    if (!reread) return { ok: false, reason: 'eligibility_unavailable' }
    snapshot = reread
  }
  return { ok: false, reason: 'eligibility_unavailable' }
}
