// FH-030S: a Passport (any N of M stops) with regions, authored as a draft, published as count rules, and
// checked against live closures: at publish, before a planned closure, and on the player's page.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  authorizeHuntAction: vi.fn(),
  loadVersionGraph: vi.fn(),
  partner: { status: 'accepted' } as Record<string, unknown>,
  updates: [] as unknown[],
  audits: [] as unknown[],
  /** Rows the partner store reads through commerce-store for one table; null is a failed read. */
  rows: {} as Record<string, Record<string, unknown>[] | null>,
  tables: {} as Record<string, Record<string, unknown>[]>,
}))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      let rows = mocks.tables[table] ?? []
      const q = {
        select: () => q,
        eq: (c: string, v: unknown) => ((rows = rows.filter((r) => r[c] === v)), q),
        in: (c: string, vs: unknown[]) => ((rows = rows.filter((r) => vs.includes(r[c]))), q),
        maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
        then: (res: (v: unknown) => unknown) => Promise.resolve({ data: rows, count: rows.length, error: null }).then(res),
      }
      return q
    },
  }),
}))
vi.mock('./store', () => ({ authorizeHuntAction: mocks.authorizeHuntAction }))
vi.mock('./run-store', async (actual) => ({ ...(await actual<typeof import('./run-store')>()), loadVersionGraph: mocks.loadVersionGraph }))
vi.mock('@/lib/spaces/store', () => ({ getSpaceById: vi.fn(), getSpaceBySlug: vi.fn() }))
vi.mock('@/lib/spaces/membership', () => ({ getSpaceMembership: vi.fn() }))
vi.mock('./commerce-store', () => ({
  db: () => ({
    from: (table: string) => {
      if (table === 'hunt_missions' || table === 'hunt_rewards') {
        const rows = mocks.rows[table]
        const r = { select: () => r, eq: () => r, then: (res: (v: unknown) => unknown) => Promise.resolve(rows ? { data: rows, count: rows.length, error: null } : { data: null, count: null, error: { message: 'down' } }).then(res) }
        return r
      }
      const q = {
        select: () => q,
        eq: () => q,
        maybeSingle: async () => ({ data: { hunt_id: 'h1', space_id: CAFE, effective_at: null, revoked_at: null, permitted_roles: [], invitee_profile_id: null, terms_version: null, ...mocks.partner }, error: null }),
        update: (patch: unknown) => (mocks.updates.push(patch), q),
        insert: async (row: unknown) => (mocks.audits.push(row), { error: null }),
        then: (res: (v: unknown) => unknown) => Promise.resolve({ data: [{ space_id: CAFE }], error: null }).then(res),
      }
      return q
    },
  }),
}))

import { closedPlacements, closedVenues, closureBlockers, CLOSED_STOP_MESSAGE } from './closures'
import { canonicalContent, draftToGraph, parseTrailDraft, publishChecklist, publishedPolicy, publishRows, remapRegions, routeGraph } from './draft'
import { evaluate, validateGraph } from './graph'
import { closeVenue as closeVenueOf } from './graph/count-rules'
import { previewRevokePartner, revokePartner } from './partner-store'
import { projectForPlayer } from './player'
import { assembleTrail, loadPublishedTrail } from './run-store'

const CAFE = '00000000-0000-4000-a030-0000000000c1'
const BOOKS = '00000000-0000-4000-a030-0000000000b2'
const stop = (n: number) => ({ place: `Place ${n}`, clue: `Clue ${n}`, placementReady: true })
const passport = (over: Record<string, unknown> = {}) => parseTrailDraft({
  title: 'Harbor passport', stops: [1, 2, 3, 4, 5].map(stop), routeTestedAtRevision: 2, permissionConfirmed: true, finishCount: 3, ...over,
})
const NOW = '2026-11-18T12:00:00Z'

describe('a resident-built Passport with a 3 of 5 threshold', () => {
  it('passes the publish checklist, venue aware, and publishes a count finish with min_count', () => {
    const d = passport()
    expect(publishChecklist(d, 2, { route: { ownerVenue: null } }).ok).toBe(true)
    const finish = publishRows(d).groups
    expect(finish).toEqual([{ key: 'finish', target_mission_key: null, target_finish: true, logic: 'count', min_count: 3, members: ['stop-1', 'stop-2', 'stop-3', 'stop-4', 'stop-5'] }])
    expect(evaluate(draftToGraph(d), ['stop-5', 'stop-1', 'stop-3'].map((mission_key) => ({ mission_key })), NOW).finished).toBe(true)
    expect(evaluate(draftToGraph(d), ['stop-5', 'stop-1'].map((mission_key) => ({ mission_key })), NOW).finished).toBe(false)
  })

  it('refuses a threshold players cannot reach, in plain words', () => {
    const item = publishChecklist(passport({ finishCount: 6 }), 2).items.find((i) => i.code === 'graph')
    expect(item).toMatchObject({ ok: false })
    expect(item?.message).toMatch(/^The Passport asks for more stops than players can reach/)
  })

  it('counts two stops at one venue once, and refuses when the Space that runs it is the only venue', () => {
    const d = passport({ venues: [{ stop: 0, venueSpaceId: CAFE }, { stop: 1, venueSpaceId: CAFE }, { stop: 2, venueSpaceId: CAFE }] })
    expect(publishChecklist(d, 2, { route: { ownerVenue: null } }).ok).toBe(true)
    expect(publishChecklist(passport({ finishCount: 4, venues: d.venues }), 2, { route: { ownerVenue: null } }).ok).toBe(false)
    expect(publishChecklist(passport(), 2, { route: { ownerVenue: 'the-space' } }).ok).toBe(false)
  })

  it('leaves a Trail in order exactly as it was', () => {
    const trail = parseTrailDraft({ title: 'Walk', stops: [1, 2, 3].map(stop), regions: [{ name: 'North', enabled: true, stops: [0] }] })
    expect(trail).not.toHaveProperty('finishCount')
    expect(publishRows(trail).groups.every((g) => g.logic === 'all' && !('min_count' in g))).toBe(true)
    expect(canonicalContent(trail)).toBe(canonicalContent({ ...trail, regions: undefined }))
    expect(publishedPolicy({ chapters: [{ chapter_key: 'old', enabled: true, members: [] }] }, trail)).not.toHaveProperty('chapters')
  })
})

describe('regions', () => {
  const regions = [{ name: 'North', enabled: true, stops: ['0', 1, 2] }, { name: 'South', enabled: true, stops: [2, 3, 4, 9] }]

  it('keeps each stop in one region and publishes them as chapters', () => {
    const d = passport({ finishCount: 2, regions })
    expect(d.regions).toEqual([{ name: 'North', enabled: true, stops: [0, 1, 2] }, { name: 'South', enabled: true, stops: [3, 4] }])
    expect(publishedPolicy(null, d).chapters).toEqual([
      { chapter_key: 'region-1', enabled: true, members: ['stop-1', 'stop-2', 'stop-3'] },
      { chapter_key: 'region-2', enabled: true, members: ['stop-4', 'stop-5'] },
    ])
    expect(publishChecklist(d, 2).ok).toBe(true)
    expect(remapRegions(d.regions ?? [], [4, 3, 2, 1])).toEqual([{ name: 'North', enabled: true, stops: [2, 3] }, { name: 'South', enabled: true, stops: [0, 1] }])
  })

  it('refuses a region whose players could not finish, naming the region', () => {
    const item = publishChecklist(passport({ finishCount: 3, regions }), 2).items.find((i) => i.code === 'graph')
    expect(item?.ok).toBe(false)
    expect(item?.message).toBe('South: players who stay in this region could not finish. Add stops to it, lower the number of stops needed, or turn the region off.')
  })
})

describe('live closures', () => {
  const partner = (spaceId: string, status: 'accepted' | 'withdrawn' | 'suspended') => ({ spaceId, status, effectiveAt: '2026-11-01T00:00:00Z', revokedAt: status === 'accepted' ? null : '2026-11-10T00:00:00Z' })

  it('closes a revoked placement and every placement at a venue whose partner left', () => {
    const venues = closedVenues([partner(CAFE, 'withdrawn'), partner(BOOKS, 'accepted')], NOW)
    expect([...venues]).toEqual([CAFE])
    const bindings = [{ placement_id: 'p1', venue_space_id: CAFE }, { placement_id: 'p2', venue_space_id: BOOKS }, { placement_id: 'p3', venue_space_id: null }]
    expect([...closedPlacements(bindings, new Set(['p3']), venues)].sort()).toEqual(['p1', 'p3'])
  })

  it('refuses at publish a route that only works through a closed venue', () => {
    const d = passport({ finishCount: 2, regions: [{ name: 'North', enabled: true, stops: [0, 1] }], venues: [{ stop: 0, venueSpaceId: CAFE }, { stop: 1, venueSpaceId: BOOKS }] })
    expect(publishChecklist(d, 2, { route: { ownerVenue: null } }).ok).toBe(true)
    expect(publishChecklist(d, 2, { route: { ownerVenue: null, closedVenues: new Set([CAFE]) } }).ok).toBe(true)
    const tight = passport({ finishCount: 2, stops: [1, 2, 3, 4].map(stop), regions: [{ name: 'North', enabled: true, stops: [0, 1] }, { name: 'South', enabled: true, stops: [2, 3] }], venues: [{ stop: 0, venueSpaceId: CAFE }, { stop: 1, venueSpaceId: BOOKS }] })
    expect(publishChecklist(tight, 2, { route: { ownerVenue: null } }).ok).toBe(true)
    expect(publishChecklist(tight, 2, { route: { ownerVenue: null, closedVenues: new Set([CAFE]) } }).items.find((i) => i.code === 'graph')?.message).toMatch(/^North: players who stay in this region could not finish/)
  })

  it('finds the planned closure that breaks a region, and lets a harmless one through', () => {
    const d = passport({ finishCount: 2, stops: [1, 2, 3, 4].map(stop), regions: [{ name: 'North', enabled: true, stops: [0, 1] }, { name: 'South', enabled: true, stops: [2, 3] }], venues: [{ stop: 0, venueSpaceId: CAFE }, { stop: 1, venueSpaceId: BOOKS }] })
    const live = routeGraph(d, [], { ownerVenue: null })
    expect(validateGraph(live).ok).toBe(true)
    expect(closureBlockers(live, CAFE).map((b) => b.code)).toContain('CHAPTER_INFEASIBLE')
    const roomy = routeGraph(passport({ finishCount: 2, venues: [{ stop: 0, venueSpaceId: CAFE }] }), [], { ownerVenue: null })
    expect(closureBlockers(roomy, CAFE)).toEqual([])
  })

  it('shows a player a closed stop as closed, and the stop still open elsewhere as open', () => {
    const missions = [1, 2, 3].map((n) => ({ mission_key: `stop-${n}`, title: `Place ${n}`, visible_body: `Clue ${n}`, locked_teaser: null, opens_at: null, closes_at: null }))
    const groups = [{ id: 'g', target_mission_key: null, target_finish: true, logic: 'count' as const, min_count: 2, group_key: 'finish' }]
    const members = missions.map((m) => ({ group_id: 'g', member_mission_key: m.mission_key }))
    const placements = [
      { mission_key: 'stop-1', placement_id: 'p1', venue_space_id: CAFE },
      { mission_key: 'stop-2', placement_id: 'p2', venue_space_id: BOOKS },
      { mission_key: 'stop-2', placement_id: 'p2b', venue_space_id: CAFE },
      { mission_key: 'stop-3', placement_id: 'p3', venue_space_id: null },
    ]
    const { graph, content } = assembleTrail(missions, groups, members, { placements, closed: closedPlacements(placements, new Set(), new Set([CAFE])) })
    expect(graph.missions[0].placements).toEqual([{ placement_key: 'p1', venue: CAFE, closed: true }])
    const view = projectForPlayer({ graph, content, credits: [], now: NOW, huntState: 'published', revision: 1 })
    expect(view.stops.map((s) => [s.key, s.state, s.placeClosed ?? false])).toEqual([['stop-1', 'closed', true], ['stop-2', 'eligible', false], ['stop-3', 'eligible', false]])
    expect(CLOSED_STOP_MESSAGE).not.toMatch(/—/)
  })
})

describe('the player page reads live closures', () => {
  it('marks the placements at a venue that withdrew as closed, only when asked', async () => {
    mocks.tables = {
      hunts: [{ id: 'h1', slug: 'harbor', visibility: 'public', status: 'live', current_version_id: 'v1', revision: 3 }],
      hunt_versions: [{ id: 'v1', hunt_id: 'h1', status: 'published', trail_title: 'Harbor passport', trail_hook: null, chapters: null }],
      hunt_missions: [1, 2].map((n) => ({ version_id: 'v1', mission_key: `stop-${n}`, title: `Place ${n}`, visible_body: `Clue ${n}`, locked_teaser: null, opens_at: null, closes_at: null })),
      hunt_rule_groups: [{ version_id: 'v1', id: 'g', target_mission_key: null, target_finish: true, logic: 'count', min_count: 1, group_key: 'finish' }],
      hunt_rule_group_members: [1, 2].map((n) => ({ version_id: 'v1', group_id: 'g', member_mission_key: `stop-${n}` })),
      hunt_mission_placements: [{ version_id: 'v1', mission_key: 'stop-1', placement_id: 'p1', venue_space_id: CAFE }, { version_id: 'v1', mission_key: 'stop-2', placement_id: 'p2', venue_space_id: null }],
      hunt_placements: [{ hunt_id: 'h1', id: 'p1', revoked_at: null }, { hunt_id: 'h1', id: 'p2', revoked_at: null }],
      hunt_partners: [{ hunt_id: 'h1', space_id: CAFE, status: 'withdrawn', effective_at: '2026-11-01T00:00:00Z', revoked_at: '2026-11-10T00:00:00Z' }],
    }
    const live = await loadPublishedTrail('harbor', { liveClosures: true })
    expect(live?.graph.missions.map((m) => m.placements)).toEqual([[{ placement_key: 'p1', venue: CAFE, closed: true }], [{ placement_key: 'p2', venue: null }]])
    const plain = await loadPublishedTrail('harbor')
    expect(plain?.graph.missions[0].placements).toEqual([{ placement_key: 'p1', venue: CAFE }])
  })
})

describe('ending a partner the live route needs', () => {
  // Owner decision, 21 December 2026: the organiser is no longer refused (`breaks_route`). The Trail
  // stays finishable on the stops that are left, so the organiser is told what changes and confirms it.
  const tight = () => routeGraph(passport({ finishCount: 2, stops: [1, 2, 3, 4].map(stop), regions: [{ name: 'North', enabled: true, stops: [0, 1] }, { name: 'South', enabled: true, stops: [2, 3] }], venues: [{ stop: 0, venueSpaceId: CAFE }, { stop: 1, venueSpaceId: BOOKS }] }), [], { ownerVenue: null })
  beforeEach(() => {
    mocks.updates.length = 0
    mocks.audits.length = 0
    mocks.partner = { status: 'accepted' }
    mocks.rows = {
      hunt_missions: [1, 2, 3, 4, 5].map((n) => ({ mission_key: `stop-${n}`, title: `Place ${n}` })),
      hunt_rewards: [{ title: 'Cafe cup', eligibility: { missions: ['stop-1'] }, retired_at: null }, { title: 'Old pin', eligibility: { missions: ['stop-1'] }, retired_at: '2026-11-01T00:00:00Z' }],
    }
    mocks.authorizeHuntAction.mockResolvedValue({ id: 'h1', ownerSpaceId: null, currentVersionId: 'v1' })
  })

  it('is not refused: the organiser is asked to confirm, told what changes, and nothing is written yet', async () => {
    mocks.loadVersionGraph.mockResolvedValue(tight())
    expect(closureBlockers(tight(), CAFE).length).toBeGreaterThan(0)
    expect(await revokePartner('h1', 'organiser', CAFE, NOW)).toEqual({ ok: false, reason: 'confirm_needed' })
    expect(mocks.updates).toEqual([])
    const preview = await previewRevokePartner('h1', 'organiser', CAFE)
    expect(preview).toMatchObject({
      ok: true,
      needsConfirm: true,
      effects: { closingStops: ['Place 1'], stopsLeft: 3, trailEnds: false, ruleShortened: true, rewards: [{ title: 'Cafe cup', why: 'stop_closed', stops: ['Place 1'] }] },
    })
  })

  it('goes ahead once the organiser confirms exactly what was shown, and the audit row keeps it', async () => {
    mocks.loadVersionGraph.mockResolvedValue(tight())
    const preview = await previewRevokePartner('h1', 'organiser', CAFE)
    if (!preview.ok || !preview.needsConfirm) throw new Error('expected a confirmation')
    expect(await revokePartner('h1', 'organiser', CAFE, NOW, preview.token)).toEqual({ ok: true })
    expect(mocks.updates).toEqual([{ status: 'suspended', revoked_at: NOW }])
    expect(mocks.audits).toEqual([expect.objectContaining({ action: 'partner_suspended', after_state: { status: 'suspended', closing_stops: 1, stops_left: 3, trail_ends: false, rewards_out_of_reach: 1 } })])
  })

  it('asks again when the Trail changed after the organiser was shown the consequences', async () => {
    mocks.loadVersionGraph.mockResolvedValue(tight())
    const preview = await previewRevokePartner('h1', 'organiser', CAFE)
    if (!preview.ok || !preview.needsConfirm) throw new Error('expected a confirmation')
    // The bookshop withdrew in the meantime: ending the cafe now leaves two stops, not three.
    mocks.loadVersionGraph.mockResolvedValue(closeVenueOf(tight(), BOOKS))
    expect(await revokePartner('h1', 'organiser', CAFE, NOW, preview.token)).toEqual({ ok: false, reason: 'effects_changed' })
    expect(await revokePartner('h1', 'organiser', CAFE, NOW, 'made-up')).toEqual({ ok: false, reason: 'effects_changed' })
    expect(mocks.updates).toEqual([])
  })

  it('ends the Trail cleanly when the last open stop is at that venue: told so, confirmed, then written', async () => {
    const one = routeGraph(passport({ finishCount: 1, stops: [stop(1)], venues: [{ stop: 0, venueSpaceId: CAFE }] }), [], { ownerVenue: null })
    mocks.loadVersionGraph.mockResolvedValue(one)
    const preview = await previewRevokePartner('h1', 'organiser', CAFE)
    expect(preview).toMatchObject({ ok: true, needsConfirm: true, effects: { closingStops: ['Place 1'], stopsLeft: 0, trailEnds: true } })
    if (!preview.ok || !preview.needsConfirm) throw new Error('expected a confirmation')
    expect(await revokePartner('h1', 'organiser', CAFE, NOW)).toEqual({ ok: false, reason: 'confirm_needed' })
    expect(await revokePartner('h1', 'organiser', CAFE, NOW, preview.token)).toEqual({ ok: true })
    expect(mocks.audits[0]).toMatchObject({ after_state: { trail_ends: true, stops_left: 0 } })
  })

  it('is refused when the live route cannot be read, with or without a confirmation', async () => {
    mocks.loadVersionGraph.mockResolvedValue(null)
    expect(await revokePartner('h1', 'organiser', CAFE, NOW)).toEqual({ ok: false, reason: 'route_unchecked' })
    expect(await revokePartner('h1', 'organiser', CAFE, NOW, 'anything')).toEqual({ ok: false, reason: 'route_unchecked' })
    expect(await previewRevokePartner('h1', 'organiser', CAFE)).toEqual({ ok: false, reason: 'route_unchecked' })
    mocks.loadVersionGraph.mockResolvedValue(tight())
    mocks.rows.hunt_rewards = null
    expect(await revokePartner('h1', 'organiser', CAFE, NOW)).toEqual({ ok: false, reason: 'route_unchecked' })
    expect(mocks.updates).toEqual([])
  })

  it('needs a confirmation even when players can finish by the published rule without that venue', async () => {
    mocks.loadVersionGraph.mockResolvedValue(routeGraph(passport({ finishCount: 2, venues: [{ stop: 0, venueSpaceId: CAFE }] }), [], { ownerVenue: null }))
    expect(await revokePartner('h1', 'organiser', CAFE, NOW)).toEqual({ ok: false, reason: 'confirm_needed' })
    const preview = await previewRevokePartner('h1', 'organiser', CAFE)
    expect(preview).toMatchObject({ ok: true, effects: { ruleShortened: false, stopsLeft: 4 } })
    if (!preview.ok || !preview.needsConfirm) throw new Error('expected a confirmation')
    expect(await revokePartner('h1', 'organiser', CAFE, NOW, preview.token)).toEqual({ ok: true })
    expect(mocks.updates).toEqual([{ status: 'suspended', revoked_at: NOW }])
  })

  it('cancelling an invite nobody answered changes nothing for players and needs no confirmation', async () => {
    mocks.partner = { status: 'invited' }
    mocks.loadVersionGraph.mockResolvedValue(tight())
    expect(await previewRevokePartner('h1', 'organiser', CAFE)).toMatchObject({ ok: true, needsConfirm: false })
    expect(await revokePartner('h1', 'organiser', CAFE, NOW)).toEqual({ ok: true })
    expect(mocks.updates).toEqual([{ status: 'expired', revoked_at: NOW }])
  })

  it('shows and writes nothing for a person who cannot run the Hunt, confirmation or not', async () => {
    mocks.loadVersionGraph.mockResolvedValue(tight())
    const preview = await previewRevokePartner('h1', 'organiser', CAFE)
    if (!preview.ok || !preview.needsConfirm) throw new Error('expected a confirmation')
    mocks.authorizeHuntAction.mockResolvedValue(null)
    expect(await previewRevokePartner('h1', 'stranger', CAFE)).toEqual({ ok: false, reason: 'forbidden' })
    expect(await revokePartner('h1', 'stranger', CAFE, NOW, preview.token)).toEqual({ ok: false, reason: 'forbidden' })
    expect(mocks.updates).toEqual([])
  })
})
