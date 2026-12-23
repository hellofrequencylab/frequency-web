/**
 * The free two-Space rehearsal (Path B, Hunts): two walls the rehearsal leans on, each asked by direct
 * call. MOCKED: the service-role client is a recording stand-in, so this proves which doors refuse and
 * that they write nothing. The database half (one credit, one reward, no browser-role write) is proved on
 * real PostgreSQL by test/local-db/hunts_two_space_route.py.
 *
 * 1. Checkpoint ownership across Spaces. A route's stops, their codes and the venue each stop names are
 *    written only through lib/hunts/store.ts, behind the Hunt's own roles. A partner Space's steward has
 *    no Hunt role, and the store never reads a partner row as authority, so a partner cannot edit a stop,
 *    assign a venue or publish, live or withdrawn, whatever its row says it permits.
 * 2. The paid gate. With every free switch on and HUNTS_COMMERCE_ENABLED off, each money door answers
 *    closed before it reads or writes anything.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type Call = { table: string; op: string }
const state = vi.hoisted(() => ({
  calls: [] as { table: string; op: string }[],
  tables: {} as Record<string, Record<string, unknown>[]>,
}))

vi.mock('@/lib/supabase/admin', () => {
  // A chainable stand-in: filters are ignored except eq(), every read answers from `state.tables`, and
  // every write is recorded. A write that reaches here is the failure this file exists to catch.
  const builder = (table: string) => {
    let rows = [...(state.tables[table] ?? [])]
    // A write answers with the rows its filters matched, unchanged: enough for the caller to carry on.
    const answer = () => ({ data: rows, error: null, count: rows.length })
    const b: Record<string, unknown> = {
      select: () => b,
      eq: (col: string, value: unknown) => { rows = rows.filter((r) => r[col] === value); return b },
      in: () => b, is: () => b, order: () => b, limit: () => b, like: () => b,
      maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
      single: async () => ({ data: rows[0] ?? null, error: null }),
      then: (resolve: (v: unknown) => unknown) => Promise.resolve(answer()).then(resolve),
    }
    for (const write of ['insert', 'update', 'upsert', 'delete']) {
      b[write] = () => { state.calls.push({ table, op: write }); return b }
    }
    state.calls.push({ table, op: 'read' })
    return b
  }
  return { createAdminClient: () => ({ from: builder, rpc: async (fn: string) => { state.calls.push({ table: fn, op: 'rpc' }); return { data: null, error: null } } }) }
})

import { decide } from './authz'
import { openDonationAsk, huntGiftAskId } from './donation-sync'
import { huntsAfterTicketSession, huntsRepairPass } from './commerce-webhook'
import { huntSwitchOn, HUNT_SWITCH_KEYS, type HuntSwitch } from './flags'
import { beginPassCheckout } from './pass-checkout'
import { huntsSponsorPass, settleSponsorMilestone } from './sponsor-settlement'
import { loadChallenges, loadTrail, markRouteTested, publishTrail, saveChallenges, trailStoreFor } from './store'
import type { TrailDraft } from './draft'

const HUNT = '00000000-0000-4000-8000-000000000021'
const STUDIO = '00000000-0000-4000-8000-000000000011' // Sample Studio runs the route
const SHOP = '00000000-0000-4000-8000-000000000012' // Sample Print Shop is the partner
const ORGANISER = 'organiser-profile'
const SHOP_STEWARD = 'shop-steward-profile'
const NOW = '2026-12-21T12:00:00.000Z'

const writes = (): Call[] => state.calls.filter((c) => c.op !== 'read')
/** The switches a free rehearsal turns on. Commerce and its three expansions are left unset. */
const FREE: HuntSwitch[] = ['enabled', 'claims', 'rewards', 'authoring', 'partners']
const MONEY: HuntSwitch[] = ['commerce', 'passes', 'gifts', 'sponsors']

function seed(partner: Record<string, unknown>) {
  state.tables = {
    hunts: [{ id: HUNT, slug: 'sample-two-stop-route', visibility: 'unlisted', owner_profile_id: null, owner_space_id: STUDIO, status: 'live', current_version_id: 'v1', revision: 4 }],
    // The organiser's own grant. The partner's steward holds none.
    hunt_roles: [{ hunt_id: HUNT, profile_id: ORGANISER, role: 'admin', expires_at: null, revoked_at: null }],
    hunt_partners: [{ hunt_id: HUNT, space_id: SHOP, effective_at: '2026-12-01T00:00:00.000Z', revoked_at: null, ...partner }],
    hunt_versions: [{ id: 'v2', hunt_id: HUNT, version_no: 2, status: 'draft', policy: { trail: { title: 'Sample two-stop route', stops: [] } }, content_hash: null, published_at: null }],
  }
}

beforeEach(() => {
  state.calls.length = 0
  for (const name of FREE) vi.stubEnv(HUNT_SWITCH_KEYS[name], 'on')
  for (const name of MONEY) vi.stubEnv(HUNT_SWITCH_KEYS[name], '')
})
afterEach(() => vi.unstubAllEnvs())

describe('checkpoint ownership across Spaces, by direct call', () => {
  const draft = { title: 'Taken over', stops: [{ place: 'Sample Studio', clue: 'x' }], venues: [{ stop: 0, venueSpaceId: SHOP }] } as unknown as TrailDraft

  it.each([
    ['a live partner with the default operator permission', { status: 'accepted', permitted_roles: ['operator'] }],
    // Even a row that claimed the editor lane would confer nothing: the store asks Hunt roles only.
    ['a live partner whose row names editor', { status: 'accepted', permitted_roles: ['operator', 'editor'] }],
    ['a partner that withdrew', { status: 'withdrawn', permitted_roles: ['operator'], revoked_at: '2026-12-20T00:00:00.000Z' }],
    ['a partner the organiser suspended', { status: 'suspended', permitted_roles: ['operator'], revoked_at: '2026-12-20T00:00:00.000Z' }],
  ])("%s cannot edit a stop, assign a venue or publish the organiser's route", async (_name, partner) => {
    seed(partner)
    const actor = { profileId: SHOP_STEWARD }
    expect(await trailStoreFor(actor).update(HUNT, 4, draft)).toEqual({ applied: false, currentRevision: 4 })
    expect(await saveChallenges(HUNT, actor, 4, [])).toEqual({ applied: false, currentRevision: 4 })
    expect(await markRouteTested(HUNT, actor, 4)).toEqual({ ok: false, currentRevision: 4 })
    expect(await publishTrail(HUNT, actor, 4, 'unlisted', true)).toEqual({ ok: false, reason: 'forbidden' })
    expect(await loadTrail(HUNT, actor)).toBeNull()
    expect(await loadChallenges(HUNT, actor)).toBeNull()
    // Nothing was written, and no stop, code or binding table was even read.
    expect(writes()).toEqual([])
    expect(state.calls.map((c) => c.table).filter((t) => /placement|mission|node|version/.test(t))).toEqual([])
  })

  it('the organiser, by contrast, reaches the draft through the same door', async () => {
    seed({ status: 'accepted', permitted_roles: ['operator'] })
    expect(await trailStoreFor({ profileId: ORGANISER }).update(HUNT, 4, draft)).toEqual({ applied: true, revision: 4 })
    expect(writes().map((c) => `${c.op}:${c.table}`)).toEqual(['update:hunts', 'update:hunt_versions'])
  })

  it('the role matrix gives a partner no placement lane at its own venue, at another Space, or after it left', () => {
    const hunt = { id: HUNT, visibility: 'unlisted' as const, ownerProfileId: null, ownerSpaceId: STUDIO }
    const row = (status: 'accepted' | 'withdrawn' | 'suspended') => ({ huntId: HUNT, spaceId: SHOP, status, effectiveAt: '2026-12-01T00:00:00.000Z', revokedAt: status === 'accepted' ? null : '2026-12-20T00:00:00.000Z', permittedRoles: ['operator'] })
    const ask = (action: Parameters<typeof decide>[0], status: 'accepted' | 'withdrawn' | 'suspended', venueSpaceId: string) =>
      decide(action, { hunt, grants: [], partners: [row(status)], actor: { profileId: SHOP_STEWARD, staffSpaceIds: [SHOP] }, ctx: { venueSpaceId, targetHuntId: HUNT }, now: NOW })

    expect(ask('manage_placement', 'accepted', SHOP)).toEqual({ allow: false, reason: 'partner_role_missing' })
    expect(ask('manage_placement', 'accepted', STUDIO).allow).toBe(false)
    for (const action of ['edit_draft', 'publish', 'grant_role', 'end'] as const) expect(ask(action, 'accepted', SHOP).allow).toBe(false)
    // The door, the station and the review queue are the partner's while it is in force, at its own venue only.
    for (const action of ['verify_claim', 'redeem_reward', 'review_claim'] as const) {
      expect(ask(action, 'accepted', SHOP)).toMatchObject({ allow: true, via: 'partner' })
      expect(ask(action, 'accepted', STUDIO).allow).toBe(false)
      expect(ask(action, 'withdrawn', SHOP)).toEqual({ allow: false, reason: 'partner_not_active' })
      expect(ask(action, 'suspended', SHOP)).toEqual({ allow: false, reason: 'partner_not_active' })
    }
  })
})

describe('the paid gate stays closed during the free rehearsal', () => {
  it('every free switch is on and every money switch is off', () => {
    expect(FREE.map(huntSwitchOn)).toEqual(FREE.map(() => true))
    expect(MONEY.map(huntSwitchOn)).toEqual(MONEY.map(() => false))
  })

  it.each(MONEY.filter((m) => m !== 'commerce'))('%s set on its own, with commerce off, opens nothing', (name) => {
    vi.stubEnv(HUNT_SWITCH_KEYS[name], 'on')
    expect(MONEY.map(huntSwitchOn)).toEqual(MONEY.map(() => false))
  })

  it('no money door reads or writes: passes, gifts, sponsor settlement and the payment hooks', async () => {
    state.tables = {}
    // A pass tier is not treated as a Hunt pass: no binding is read, so no Hunt price or benefit applies.
    expect(await beginPassCheckout({ eventId: 'event-1', ticketTypeId: 'tier-1', qty: 1 })).toEqual({ purchase: null })
    expect(await openDonationAsk(HUNT)).toBeNull()
    expect(await huntGiftAskId(HUNT, STUDIO)).toBeNull()
    expect(await settleSponsorMilestone(HUNT)).toEqual({ step: 'switch_off' })
    expect(await huntsSponsorPass()).toBeNull()
    expect(await huntsAfterTicketSession('cs_test_sample')).toBeUndefined()
    expect(await huntsRepairPass()).toBeNull()
    expect(state.calls).toEqual([])
  })
})
