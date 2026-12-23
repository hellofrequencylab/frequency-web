import { beforeEach, describe, expect, it, vi } from 'vitest'

// Device Studio / Membership Card: WHY each off card on a Space's "Counter scanners" list is off
// (offCardStates in ./store.ts, read through listMemberCards). The list offers "switch back on" only
// for a card its holder paused, so a wrong answer here would offer back a revoked or replaced card, or
// show one Space another Space's cards.
//
// The gate under test is the real scannerOwnerGate, read on every call. MOCKED: the session, the Space
// seats, and the database, an in-memory stand-in that really applies the filters each query sends and
// can be told a column does not exist yet (a database without the proposed migrations). What the
// database itself enforces is proven on real PostgreSQL in test/local-db/card_team_switch.py and
// card_space_switch_on.py. No card, chip or scanner is involved.

const STUDIO = 'space-sample-studio'
const SECOND = 'space-second-studio'

type Row = Record<string, unknown>
let cards: Row[]
/** Columns this database does not have yet. A query that names one is refused, as PostgREST refuses it. */
let missing: Set<string>
let viewer: { id: string; webRole: 'none' | 'admin' | 'janitor' } | null
let seats: Record<string, Record<string, string>>
/** Every member_cards read: the columns it named and the Space it was scoped to. */
let reads: { columns: string; space: unknown }[]

const PEOPLE = [
  { id: 'local-member', display_name: 'Local Member', handle: 'local-member' },
  { id: 'second-member', display_name: 'Second Member', handle: 'second-member' },
]

function query(table: string) {
  const filters: ((r: Row) => boolean)[] = []
  const named: string[] = []
  let columns = ''
  let space: unknown
  const run = () => {
    if (table === 'profiles') return { data: PEOPLE.filter((r) => filters.every((f) => f(r))), error: null }
    if (table !== 'member_cards') return { data: [], error: null }
    reads.push({ columns, space })
    const gone = [...columns.split(',').map((c) => c.trim()), ...named].find((c) => missing.has(c))
    if (gone) return { data: null, error: { code: '42703', message: `column member_cards.${gone} does not exist` } }
    return { data: cards.filter((r) => filters.every((f) => f(r))).map((r) => ({ ...r })), error: null }
  }
  // Self-referencing chain, typed loosely like the untyped admin handle it stands in for.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const b: any = {
    select: (cols: string) => ((columns = cols), b),
    eq: (c: string, v: unknown) => (named.push(c), c === 'space_id' && (space = v), filters.push((r) => r[c] === v), b),
    is: (c: string, v: unknown) => (named.push(c), filters.push((r) => (r[c] ?? null) === v), b),
    not: (c: string, _o: string, v: unknown) => (named.push(c), filters.push((r) => (r[c] ?? null) !== v), b),
    in: (c: string, v: unknown[]) => (filters.push((r) => v.includes(r[c])), b),
    order: () => b,
    limit: () => b,
    then: (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => Promise.resolve(run()).then(res, rej),
  }
  return b
}

vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: query }) }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => viewer, getRealCallerWebRole: async () => viewer?.webRole ?? 'none' }))
vi.mock('@/lib/admin/audit', () => ({ logAdminAction: vi.fn() }))
vi.mock('@/lib/spaces/store', () => ({
  getSpaceById: async (id: string) => (id === STUDIO || id === SECOND ? { id, slug: id, ownerProfileId: null } : null),
}))
vi.mock('@/lib/spaces/membership', () => ({ getSpaceMembership: async () => null }))
vi.mock('@/lib/spaces/entitlements', () => ({
  getSpaceCapabilities: async (space: { id: string }, profileId: string) => {
    const role = seats[space.id]?.[profileId] ?? null
    return { role, canEditProfile: role === 'owner' || role === 'admin' || role === 'moderator' }
  },
}))
// The check-in function at its default: moderator and up.
vi.mock('@/lib/spaces/functions', () => ({
  spaceFunctionAccess: (_s: unknown, fn: string, role: string | null) => fn === 'checkin' && ['owner', 'admin', 'moderator'].includes(role ?? ''),
}))

const { listMemberCards } = await import('./store')

const T = '2026-12-21T10:00:00Z'
const card = (id: string, space: string, extra: Row = {}): Row => ({
  id, profile_id: 'local-member', space_id: space, issued_by: null, active: false, created_at: T, last_used_at: null,
  replaced_by: null, paused_by_holder_at: null, paused_by_space_at: null, ...extra,
})
const states = async (space: string) => Object.fromEntries((await listMemberCards(space)).map((c) => [c.id, c.state]))

beforeEach(() => {
  viewer = { id: 'studio-staff', webRole: 'none' }
  seats = { [STUDIO]: { 'studio-staff': 'moderator', 'studio-viewer': 'viewer' }, [SECOND]: { 'second-staff': 'owner' } }
  missing = new Set()
  reads = []
  cards = [
    card('on', STUDIO, { active: true }),
    card('paused-by-member', STUDIO, { paused_by_holder_at: T }),
    card('paused-by-space', STUDIO, { paused_by_space_at: T }),
    card('replaced', STUDIO, { replaced_by: 'on' }),
    card('replaced-while-space-paused', STUDIO, { replaced_by: 'on', paused_by_space_at: T }),
    card('paused-by-both', STUDIO, { paused_by_holder_at: T, paused_by_space_at: T }),
    card('revoked', STUDIO),
    // The second Space's cards, one of each kind that could be mistaken for the first Space's.
    card('second-on', SECOND, { active: true, profile_id: 'second-member' }),
    card('second-paused-by-space', SECOND, { paused_by_space_at: T, profile_id: 'second-member' }),
    card('second-paused-by-member', SECOND, { paused_by_holder_at: T, profile_id: 'second-member' }),
    // A Frequency-wide member card belongs to no Space's list.
    card('member-wide', null as unknown as string, { paused_by_holder_at: T }),
  ]
})

describe('why an off card is off, on the Space’s own list', () => {
  it('names each reason, and a replaced card reads replaced whatever else is on it', async () => {
    expect(await states(STUDIO)).toEqual({
      on: 'on',
      'paused-by-member': 'paused_by_member',
      'paused-by-space': 'paused_by_space',
      replaced: 'replaced',
      'replaced-while-space-paused': 'replaced',
      'paused-by-both': 'paused_by_member',
      revoked: 'revoked',
    })
  })

  it('reads only this Space’s rows: every card read is scoped to the Space that was asked for', async () => {
    await states(STUDIO)
    expect(reads.length).toBe(3) // the list, the holder and replacement marks, the Space pause mark
    expect(reads.every((r) => r.space === STUDIO)).toBe(true)
  })

  it('does not read why cards are off when none is off', async () => {
    cards = [card('on', STUDIO, { active: true })]
    expect(await states(STUDIO)).toEqual({ on: 'on' })
    expect(reads.length).toBe(1)
  })
})

describe('a second Space', () => {
  it('its own owner sees its own cards and reasons, and none of the first Space’s', async () => {
    viewer = { id: 'second-staff', webRole: 'none' }
    expect(await states(SECOND)).toEqual({ 'second-on': 'on', 'second-paused-by-space': 'paused_by_space', 'second-paused-by-member': 'paused_by_member' })
    expect(reads.every((r) => r.space === SECOND)).toBe(true)
  })

  it('the first Space’s list never carries the second Space’s cards or a Frequency-wide card', async () => {
    const ids = Object.keys(await states(STUDIO))
    expect(ids.some((id) => id.startsWith('second-'))).toBe(false)
    expect(ids).not.toContain('member-wide')
  })

  it('the second Space’s owner asking for the first Space gets nothing, and the database is never read', async () => {
    viewer = { id: 'second-staff', webRole: 'none' }
    expect(await listMemberCards(STUDIO)).toEqual([])
    expect(reads).toEqual([])
  })
})

describe('the wrong actor', () => {
  it.each([
    ['signed out', null],
    ['the card’s holder, a member with no seat', { id: 'local-member', webRole: 'none' as const }],
    ['a viewer on the Space’s team (below the check-in role)', { id: 'studio-viewer', webRole: 'none' as const }],
    ['the owner of a second Space', { id: 'second-staff', webRole: 'none' as const }],
  ])('%s gets an empty list and no card is read', async (_who, who) => {
    viewer = who
    expect(await listMemberCards(STUDIO)).toEqual([])
    expect(reads).toEqual([])
  })

  it('a Space that does not exist answers nothing', async () => {
    expect(await listMemberCards('space-nowhere')).toEqual([])
    expect(reads).toEqual([])
  })

  it('a staffer whose seat was removed with the page open gets nothing on the next read', async () => {
    expect(Object.keys(await states(STUDIO)).length).toBe(7)
    delete seats[STUDIO]!['studio-staff']
    reads = []
    expect(await listMemberCards(STUDIO)).toEqual([])
    expect(reads).toEqual([])
  })

  // Not a wrong actor: platform staff may LOOK at a Space's list (scannerOwnerGate 'read'), never write.
  // Who may write is proven in switch-back-on.test.ts.
  it.each(['janitor', 'admin'] as const)('platform staff (%s) looking in may read the list, still only that Space’s', async (webRole) => {
    viewer = { id: 'platform-1', webRole }
    expect((await states(STUDIO))['paused-by-space']).toBe('paused_by_space')
    expect(reads.every((r) => r.space === STUDIO)).toBe(true)
  })
})

describe('a database without the proposed columns', () => {
  it('without the Space pause column the list still loads; that card reads revoked and the other reasons stand', async () => {
    missing = new Set(['paused_by_space_at'])
    expect(await states(STUDIO)).toEqual({
      on: 'on',
      'paused-by-member': 'paused_by_member',
      'paused-by-space': 'revoked',
      replaced: 'replaced',
      'replaced-while-space-paused': 'replaced',
      'paused-by-both': 'paused_by_member',
      revoked: 'revoked',
    })
  })

  it('without the replacement and holder columns the Space pause still reads, and nothing is offered back by mistake', async () => {
    missing = new Set(['replaced_by', 'paused_by_holder_at'])
    const got = await states(STUDIO)
    expect(got['paused-by-member']).toBe('revoked')
    expect(got.replaced).toBe('revoked')
    expect(got['paused-by-space']).toBe('paused_by_space')
    expect(Object.values(got)).not.toContain('paused_by_member')
  })

  it('without any of them every off card reads revoked', async () => {
    missing = new Set(['replaced_by', 'paused_by_holder_at', 'paused_by_space_at'])
    const got = await states(STUDIO)
    expect(Object.keys(got).length).toBe(7)
    expect(new Set(Object.values(got))).toEqual(new Set(['on', 'revoked']))
  })
})
