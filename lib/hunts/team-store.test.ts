// FH-043: the team door reads the caller's own membership and nothing else picks the team or the run.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  rpc: vi.fn(),
  loadScanPlacement: vi.fn(),
  loadPublishedTrail: vi.fn(),
  loadUniquePlacementMission: vi.fn(),
}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: mocks.from }) }))
vi.mock('./claim-store', () => ({ loadScanPlacement: mocks.loadScanPlacement }))
vi.mock('./run-store', () => ({ loadPublishedTrail: mocks.loadPublishedTrail }))
const loadClosedPlacements = vi.hoisted(() => vi.fn())
vi.mock('./live-closures', () => ({ loadClosedPlacements }))
const finishRunIfDone = vi.hoisted(() => vi.fn())
vi.mock('./run-finish', () => ({ finishRunIfDone }))
vi.mock('./staff-store', () => ({ huntRpc: () => mocks.rpc, loadUniquePlacementMission: mocks.loadUniquePlacementMission }))

import { issueClaimToken } from './placement'
import { claimAsTeamMember, joinMyTeam, leaveMyTeam, lockMyTeam, myTeam, myTeamPanel, openTeamClaim, shareTeamReward, startTeam } from './team-store'

const TEAM = '00000000-0000-4000-a043-0000000000aa'
type Row = Record<string, unknown>
let tables: Record<string, Row[]>

/** A tiny PostgREST stand-in: eq / is / in filters, maybeSingle, and an awaited list with an exact count. */
function fakeFrom(table: string) {
  let rows = tables[table] ?? []
  const q = {
    select: () => q,
    eq(column: string, value: unknown) { rows = rows.filter((r) => r[column] === value); return q },
    is(column: string, value: unknown) { rows = rows.filter((r) => (r[column] ?? null) === value); return q },
    in(column: string, values: unknown[]) { rows = rows.filter((r) => values.includes(r[column])); return q },
    maybeSingle: async () => ({ data: rows.length === 1 ? rows[0] : null, error: null }),
    then: (resolve: (v: { data: Row[]; count: number; error: null }) => unknown) => resolve({ data: rows, count: rows.length, error: null }),
  }
  return q
}

const trail = {
  huntId: 'hunt-1', slug: 'coast-trail', versionId: 'v1', revision: 3, title: 'Coast', huntState: 'published',
  graph: {
    missions: [{ mission_key: 'stop-1', rule_groups: [] }, { mission_key: 'stop-2', rule_groups: [{ logic: 'all', members: ['stop-1'] }] }],
    finish: { rule_groups: [{ logic: 'all', members: ['stop-2'] }] },
  },
  content: [],
}
const input = { slug: 'coast-trail', code: 'stop-code-1', idempotencyKey: 'key-12345678', nowEpoch: 1_800_000_000 }

beforeEach(() => {
  finishRunIfDone.mockResolvedValue({ step: 'not_finished' })
  vi.stubEnv('HUNTS_ENABLED', '1')
  vi.stubEnv('HUNTS_CLAIMS_ENABLED', '1')
  vi.stubEnv('HUNTS_TEAMS_ENABLED', '1')
  tables = {
    hunts: [{ id: 'hunt-1', slug: 'coast-trail', status: 'live', visibility: 'unlisted', current_version_id: 'v1' }],
    hunt_teams: [{ id: TEAM, hunt_id: 'hunt-1', version_id: 'v1', name: 'The Lanterns', state: 'locked', run_id: 'team-run' }],
    hunt_team_members: [
      { team_id: TEAM, hunt_id: 'hunt-1', profile_id: 'captain', role: 'captain', left_at: null },
      { team_id: TEAM, hunt_id: 'hunt-1', profile_id: 'member', role: 'member', left_at: null },
      { team_id: TEAM, hunt_id: 'hunt-1', profile_id: 'departed', role: 'member', left_at: '2026-11-02T00:00:00Z' },
    ],
    hunt_progress: [],
  }
  mocks.from.mockImplementation(fakeFrom)
  mocks.loadScanPlacement.mockResolvedValue({ id: 'pl-1', huntId: 'hunt-1', revokedAt: null, huntSlug: 'coast-trail' })
  mocks.loadPublishedTrail.mockResolvedValue(trail)
  mocks.loadUniquePlacementMission.mockResolvedValue('stop-1')
  mocks.rpc.mockResolvedValue({ data: { result: 'credited', claim_id: 'c1' }, error: null })
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetAllMocks()
})

describe('claimAsTeamMember', () => {
  it('credits the team run for a roster member, through the team door', async () => {
    expect(await claimAsTeamMember('member', input)).toEqual({ ok: true, result: 'credited', replayed: false })
    expect(finishRunIfDone).toHaveBeenCalledWith('team-run')
    const [fn, args] = mocks.rpc.mock.calls[0]
    expect(fn).toBe('hunt_team_claim_apply')
    expect(args).toMatchObject({ p_actor: 'member', p_team_id: TEAM, p_mission_key: 'stop-1', p_placement_id: 'pl-1', p_expected_progress_count: 0 })
  })

  it.each(['outsider', 'departed'])('refuses %s before any database command', async (who) => {
    expect(await claimAsTeamMember(who, input)).toEqual({ ok: false, reason: 'not_on_team' })
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  it('refuses until the roster is locked', async () => {
    tables.hunt_teams[0] = { ...tables.hunt_teams[0], state: 'forming', run_id: null }
    expect(await claimAsTeamMember('member', input)).toEqual({ ok: false, reason: 'roster_not_locked' })
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  it('a stop the team already holds is one credit, and no second command', async () => {
    tables.hunt_progress = [{ run_id: 'team-run', mission_key: 'stop-1', disposition: 'credited' }]
    expect(await claimAsTeamMember('captain', input)).toEqual({ ok: true, result: 'already_credited', replayed: false })
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  it('does not credit a stop the team has not reached', async () => {
    mocks.loadUniquePlacementMission.mockResolvedValue('stop-2')
    expect(await claimAsTeamMember('member', input)).toEqual({ ok: false, reason: 'mission_not_eligible' })
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  // Owner decision, 21 December 2026: a stop whose venue left does not lock the stops after it.
  it('opens the stop after a venue that left, and never skips a stop that is still open', async () => {
    const placed = { ...trail, graph: { ...trail.graph, missions: trail.graph.missions.map((m, i) => ({ ...m, placements: [{ placement_key: `pl-${i}`, venue: `venue-${i}` }] })) } }
    mocks.loadPublishedTrail.mockResolvedValue(placed)
    mocks.loadUniquePlacementMission.mockResolvedValue('stop-2')
    loadClosedPlacements.mockResolvedValue([])
    expect(await claimAsTeamMember('member', input)).toEqual({ ok: false, reason: 'mission_not_eligible' })
    loadClosedPlacements.mockResolvedValue(['pl-0'])
    expect(await claimAsTeamMember('member', input)).toEqual({ ok: true, result: 'credited', replayed: false })
    expect(loadClosedPlacements).toHaveBeenLastCalledWith('hunt-1', 'v1')
    expect(mocks.rpc).toHaveBeenCalledTimes(1)
    expect(mocks.rpc.mock.calls[0][1]).toMatchObject({ p_mission_key: 'stop-2' })
  })

  // While migration 20270402120100 is not installed the team door guards the venue Space itself
  // (lib/hunts/claim-space-guard.ts), the same as the solo door.
  describe('a venue Space that is not active', () => {
    beforeEach(() => {
      tables.hunt_mission_placements = [{ version_id: 'v1', mission_key: 'stop-1', placement_id: 'pl-1', venue_space_id: 'space-shop' }]
      tables.spaces = [{ id: 'space-shop', status: 'active' }]
      tables.hunt_runs = [{ id: 'team-run', subject_profile_id: 'captain' }]
    })

    it('suspended before the write: the team command is never called', async () => {
      tables.spaces[0].status = 'suspended'
      expect(await claimAsTeamMember('member', input)).toEqual({ ok: true, result: 'venue_not_active', replayed: false })
      expect(mocks.rpc).not.toHaveBeenCalled()
      expect(finishRunIfDone).not.toHaveBeenCalled()
    })

    it('suspended while the command runs: the member reads closed, the command\'s rule is asked as the captain, and nothing is finished on that credit', async () => {
      mocks.rpc.mockImplementation(async (fn: string) => {
        if (fn === 'hunt_claim_apply') return { data: { result: 'already_credited' }, error: null }
        tables.spaces[0].status = 'suspended'
        return { data: { result: 'credited', claim_id: 'c1' }, error: null }
      })
      // The void's first write must land on the credit; this stand-in has no delete, so add one that records it.
      const removed: string[] = []
      mocks.from.mockImplementation((table: string) => {
        const q = fakeFrom(table) as ReturnType<typeof fakeFrom> & Record<string, unknown>
        let wrote = false
        const write = () => { wrote = true; return q }
        Object.assign(q, { delete: () => { removed.push(table); return write() }, update: write, insert: write })
        const list = q.then
        q.then = ((resolve: Parameters<typeof list>[0]) => (wrote && table === 'hunt_progress' ? resolve({ data: [{ run_id: 'team-run' }], count: 1, error: null }) : list(resolve))) as typeof list
        return q
      })
      expect(await claimAsTeamMember('member', input)).toEqual({ ok: true, result: 'venue_not_active', replayed: false })
      expect(mocks.rpc.mock.calls.map((c) => c[0])).toEqual(['hunt_team_claim_apply', 'hunt_claim_apply'])
      expect(mocks.rpc.mock.calls[1][1]).toMatchObject({ p_actor: 'captain', p_run_id: 'team-run', p_mission_key: 'stop-1', p_placement_id: 'pl-1' })
      expect(removed[0]).toBe('hunt_progress')
      expect(finishRunIfDone).not.toHaveBeenCalled()
    })

    it('active throughout: credited as before', async () => {
      expect(await claimAsTeamMember('member', input)).toEqual({ ok: true, result: 'credited', replayed: false })
      expect(finishRunIfDone).toHaveBeenCalledWith('team-run')
    })
  })

  it('a code at a venue already read as closed is answered as a closed place, with no command', async () => {
    const placed = { ...trail, graph: { ...trail.graph, missions: trail.graph.missions.map((m, i) => ({ ...m, placements: [{ placement_key: `pl-${i + 1}`, venue: `venue-${i}` }] })) } }
    mocks.loadPublishedTrail.mockResolvedValue(placed)
    loadClosedPlacements.mockResolvedValue(['pl-1'])
    expect(await claimAsTeamMember('member', input)).toEqual({ ok: true, result: 'venue_not_active', replayed: false })
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  it('rereads once when a teammate credited in between, then stops', async () => {
    mocks.rpc.mockResolvedValue({ data: { result: 'stale_progress' }, error: null })
    expect(await claimAsTeamMember('member', input)).toEqual({ ok: true, result: 'stale_progress', replayed: false })
    expect(mocks.rpc).toHaveBeenCalledTimes(2)
  })

  it('refuses a code from another Trail, a revoked code and a stop with no single binding', async () => {
    mocks.loadScanPlacement.mockResolvedValueOnce({ id: 'pl-1', huntId: 'hunt-9', revokedAt: null, huntSlug: 'other' })
    expect(await claimAsTeamMember('member', input)).toEqual({ ok: false, reason: 'placement_not_found' })
    mocks.loadScanPlacement.mockResolvedValueOnce({ id: 'pl-1', huntId: 'hunt-1', revokedAt: '2026-11-01T00:00:00Z', huntSlug: 'coast-trail' })
    expect(await claimAsTeamMember('member', input)).toEqual({ ok: false, reason: 'placement_not_found' })
    mocks.loadUniquePlacementMission.mockResolvedValue(null)
    expect(await claimAsTeamMember('member', input)).toEqual({ ok: false, reason: 'mission_binding_unavailable' })
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  it('a team formed on an earlier edition does not credit against the new one', async () => {
    mocks.loadPublishedTrail.mockResolvedValue({ ...trail, versionId: 'v2' })
    expect(await claimAsTeamMember('member', input)).toEqual({ ok: false, reason: 'eligibility_unavailable' })
    expect(mocks.rpc).not.toHaveBeenCalled()
  })
})

describe('roster commands', () => {
  it('shows a member their own team as a count, never a roster', async () => {
    const team = await myTeam('member', 'coast-trail')
    expect(team).toEqual({ teamId: TEAM, huntId: 'hunt-1', versionId: 'v1', name: 'The Lanterns', state: 'locked', runId: 'team-run', captain: false, size: 2 })
    expect(await myTeam('outsider', 'coast-trail')).toBeNull()
    expect(await myTeam('departed', 'coast-trail')).toBeNull()
  })

  it('starts a team only on a live Trail, with the profile the action derived', async () => {
    mocks.rpc.mockResolvedValue({ data: { result: 'created', team_id: TEAM }, error: null })
    expect(await startTeam('captain', { slug: 'coast-trail', name: 'New' })).toMatchObject({ result: 'created', teamId: TEAM })
    expect(mocks.rpc.mock.calls[0][1]).toMatchObject({ p_actor: 'captain', p_hunt_id: 'hunt-1' })
    expect(await startTeam('captain', { slug: 'no-such-trail', name: 'New' })).toEqual({ result: 'hunt_not_live' })
    expect(mocks.rpc).toHaveBeenCalledTimes(1)
  })

  it('refuses a malformed team id without asking the database', async () => {
    expect(await joinMyTeam('p', { teamId: 'not-a-uuid', inviteCode: 'ABC' })).toEqual({ result: 'bad_invite' })
    expect(await lockMyTeam('p', 'x')).toEqual({ result: 'not_on_team' })
    expect(await leaveMyTeam('p', 'x')).toEqual({ result: 'not_on_team' })
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  it('passes join, lock and leave to the database, which decides', async () => {
    mocks.rpc.mockResolvedValueOnce({ data: { result: 'joined' }, error: null })
    expect(await joinMyTeam('p', { teamId: TEAM, inviteCode: 'ABCDEFGH23' })).toEqual({ result: 'joined' })
    mocks.rpc.mockResolvedValueOnce({ data: { result: 'not_captain' }, error: null })
    expect(await lockMyTeam('p', TEAM)).toMatchObject({ result: 'not_captain' })
    mocks.rpc.mockResolvedValueOnce({ data: { result: 'left', disbanded: true }, error: null })
    expect(await leaveMyTeam('p', TEAM)).toEqual({ result: 'left', disbanded: true, captainId: null })
  })
})

describe('the scan hand-off (FH-043S)', () => {
  beforeEach(() => vi.stubEnv('HUNTS_PROOF_SECRET', 'test-proof-secret'))

  it('issues a landing token bound to the team run, and the scan credits the team with it', async () => {
    const opened = await openTeamClaim('member', 'stop-code-1', input.nowEpoch)
    if (!opened) throw new Error('a locked member must get a team token')
    expect(await claimAsTeamMember('member', { ...input, token: opened.token })).toEqual({ ok: true, result: 'credited', replayed: false })
    expect(mocks.rpc.mock.calls[0][1]).toMatchObject({ p_actor: 'member', p_team_id: TEAM })
  })

  it('refuses a solo-run token, another stop\'s token and an expired token before any command', async () => {
    const solo = issueClaimToken({ secret: 'test-proof-secret', scope: { runId: 'member-own-run', placementId: 'pl-1' }, now: input.nowEpoch })
    const otherStop = issueClaimToken({ secret: 'test-proof-secret', scope: { runId: 'team-run', placementId: 'pl-2' }, now: input.nowEpoch })
    const expired = issueClaimToken({ secret: 'test-proof-secret', scope: { runId: 'team-run', placementId: 'pl-1' }, now: input.nowEpoch - 3600 })
    for (const token of [solo, otherStop, expired, 'not-a-token']) {
      expect(await claimAsTeamMember('member', { ...input, token })).toEqual({ ok: false, reason: 'bad_token' })
    }
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  it('gives no team token to an outsider, a departed member, a forming team or a revoked code', async () => {
    expect(await openTeamClaim('outsider', 'stop-code-1', input.nowEpoch)).toBeNull()
    expect(await openTeamClaim('departed', 'stop-code-1', input.nowEpoch)).toBeNull()
    mocks.loadScanPlacement.mockResolvedValueOnce({ id: 'pl-1', huntId: 'hunt-1', revokedAt: '2026-11-01T00:00:00Z', huntSlug: 'coast-trail' })
    expect(await openTeamClaim('member', 'stop-code-1', input.nowEpoch)).toBeNull()
    tables.hunt_teams[0] = { ...tables.hunt_teams[0], state: 'forming', run_id: null }
    expect(await openTeamClaim('member', 'stop-code-1', input.nowEpoch)).toBeNull()
  })

  it('shows the panel a count of the team\'s stops once locked, and none while forming', async () => {
    tables.hunt_progress = [
      { run_id: 'team-run', mission_key: 'stop-1', disposition: 'credited' },
      { run_id: 'other-run', mission_key: 'stop-1', disposition: 'credited' },
    ]
    expect(await myTeamPanel('member', 'coast-trail')).toMatchObject({ teamId: TEAM, size: 2, stopsDone: 1 })
    tables.hunt_teams[0] = { ...tables.hunt_teams[0], state: 'forming', run_id: null }
    expect(await myTeamPanel('captain', 'coast-trail')).toMatchObject({ captain: true, stopsDone: null })
    expect(await myTeamPanel('outsider', 'coast-trail')).toBeNull()
  })
})

describe('FH-043T: the roster as first names, and the team reward', () => {
  beforeEach(() => {
    tables.hunt_team_members = [
      { team_id: TEAM, hunt_id: 'hunt-1', profile_id: 'captain', role: 'captain', joined_at: '2026-11-01T10:00:00Z', left_at: null },
      { team_id: TEAM, hunt_id: 'hunt-1', profile_id: 'member', role: 'member', joined_at: '2026-11-01T10:05:00Z', left_at: null },
      { team_id: TEAM, hunt_id: 'hunt-1', profile_id: 'departed', role: 'member', joined_at: '2026-11-01T10:01:00Z', left_at: '2026-11-02T00:00:00Z' },
    ]
    tables.profiles = [
      { id: 'captain', display_name: 'Maya Lopez', handle: 'mayal' },
      { id: 'member', display_name: 'sam@example.com', handle: 'sam' },
      { id: 'departed', display_name: 'Gone Person', handle: 'gone' },
      { id: 'stranger', display_name: 'Not On Team', handle: 'x' },
    ]
    tables.hunt_team_awards = [
      { team_id: TEAM, award_key: 'finisher', profile_id: 'captain', units: 1 },
      { team_id: TEAM, award_key: 'finisher', profile_id: 'member', units: 0 },
      { team_id: TEAM, award_key: 'badge', profile_id: 'member', units: 1 },
    ]
    tables.hunt_rewards = [
      { hunt_id: 'hunt-1', version_id: 'v1', reward_key: 'finisher', title: 'Free coffee' },
      { hunt_id: 'hunt-1', version_id: 'v1', reward_key: 'badge', title: 'Coast badge' },
    ]
  })

  it('a member reads active teammates as first names, and nothing else about them', async () => {
    const panel = await myTeamPanel('member', 'coast-trail')
    expect(panel?.roster).toEqual([
      { firstName: 'Maya', captain: true, you: false },
      { firstName: 'Teammate', captain: false, you: true },
    ])
    const sent = JSON.stringify(panel?.roster)
    for (const secret of ['Lopez', 'mayal', 'example.com', 'Gone', 'profile', 'departed']) expect(sent).not.toContain(secret)
    expect(await myTeamPanel('stranger', 'coast-trail')).toBeNull()
  })

  it('a member reads their own share of each team reward, not a teammate\'s', async () => {
    expect((await myTeamPanel('member', 'coast-trail'))?.awards).toEqual([{ title: 'Coast badge', units: 1 }])
    expect((await myTeamPanel('captain', 'coast-trail'))?.awards).toEqual([{ title: 'Free coffee', units: 1 }])
  })

  it('splits a badge one each and an item as one for the team, through the allocation command', async () => {
    mocks.rpc.mockResolvedValue({ data: { result: 'allocated', replayed: false, shares: [{ profile_id: 'captain', units: 1 }, { profile_id: 'member', units: 1 }] }, error: null })
    expect(await shareTeamReward('captain', 'team-run', { key: 'badge', kind: 'badge' })).toEqual({ shared: true, units: 2, mine: 1, replayed: false })
    expect(mocks.rpc).toHaveBeenLastCalledWith('hunt_team_award_allocate', { p_actor: 'captain', p_team_id: TEAM, p_award_key: 'badge', p_units: 2 })

    mocks.rpc.mockResolvedValue({ data: { result: 'allocated', replayed: true, shares: [{ profile_id: 'captain', units: 1 }, { profile_id: 'member', units: 0 }] }, error: null })
    expect(await shareTeamReward('captain', 'team-run', { key: 'finisher', kind: 'item' })).toEqual({ shared: true, units: 1, mine: 1, replayed: true })
    expect(mocks.rpc).toHaveBeenLastCalledWith('hunt_team_award_allocate', { p_actor: 'captain', p_team_id: TEAM, p_award_key: 'finisher', p_units: 1 })
  })

  it('shares nothing for a solo run, an unlocked roster, a refusal, or with teams off', async () => {
    expect(await shareTeamReward('captain', 'solo-run', { key: 'badge', kind: 'badge' })).toEqual({ shared: false })
    mocks.rpc.mockResolvedValue({ data: { result: 'not_on_team' }, error: null })
    expect(await shareTeamReward('stranger', 'team-run', { key: 'badge', kind: 'badge' })).toEqual({ shared: false })
    tables.hunt_teams[0] = { ...tables.hunt_teams[0], state: 'forming' }
    mocks.rpc.mockClear()
    expect(await shareTeamReward('captain', 'team-run', { key: 'badge', kind: 'badge' })).toEqual({ shared: false })
    vi.stubEnv('HUNTS_TEAMS_ENABLED', '')
    expect(await shareTeamReward('captain', 'team-run', { key: 'badge', kind: 'badge' })).toEqual({ shared: false })
    expect(mocks.rpc).not.toHaveBeenCalled()
  })
})

describe('dark', () => {
  it.each(['HUNTS_ENABLED', 'HUNTS_CLAIMS_ENABLED', 'HUNTS_TEAMS_ENABLED'])('with %s off nothing is read or written', async (flag) => {
    vi.stubEnv(flag, '')
    expect(await claimAsTeamMember('member', input)).toEqual({ ok: false, reason: 'disabled' })
    expect(await startTeam('captain', { slug: 'coast-trail', name: 'New' })).toEqual({ result: 'disabled' })
    expect(await joinMyTeam('p', { teamId: TEAM, inviteCode: 'A' })).toEqual({ result: 'disabled' })
    expect(await lockMyTeam('p', TEAM)).toEqual({ result: 'disabled' })
    expect(await leaveMyTeam('p', TEAM)).toEqual({ result: 'disabled' })
    expect(await myTeam('member', 'coast-trail')).toBeNull()
    expect(mocks.from).not.toHaveBeenCalled()
    expect(mocks.rpc).not.toHaveBeenCalled()
    expect(mocks.loadScanPlacement).not.toHaveBeenCalled()
  })
})
