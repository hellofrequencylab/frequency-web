import { beforeEach, describe, expect, it, vi } from 'vitest'

// Membership Card: the member's own lost-card switch, and what their card list says. MOCKED: an
// in-memory stand-in for the service-role client that really applies the filters each query sends, so
// a missing scope shows up as a changed row. The database rules it leans on (a replaced card stays off,
// one live card per slot) are proven on real PostgreSQL in test/local-db/card_lifecycle.py.

type Row = Record<string, unknown>
let cards: Row[] = []
let caller: string | null = 'member-1'
/** False = the replacement migration is not applied: any query naming its columns errors. */
let migrated = true
const NEW_COLUMNS = ['replaced_by', 'slot_id', 'replaced_at']
/** False = the switch-back-on migration (20270402060100) is not applied. */
let pauseMarkMigrated = true
const PAUSE_COLUMNS = ['paused_by_holder_at', 'switched_on_by', 'switched_on_at']
/** False = the Space pause migration (20270402060200) is not applied. */
let spacePauseMigrated = true
const SPACE_PAUSE_COLUMNS = ['paused_by_space_at']
/** True = the member already holds the most live cards allowed: the cap trigger refuses a switch-on. */
let atCap = false
/** Who passes the Space owner gate. */
let spaceOwnerOf: string | null = null

function query(table: string) {
  const filters: ((r: Row) => boolean)[] = []
  let patch: Row | null = null
  const named: string[] = []
  const filtered: string[] = []
  const run = () => {
    if (table !== 'member_cards') return { data: [], error: null }
    if (!migrated && named.some((c) => NEW_COLUMNS.includes(c))) return { data: null, error: { code: '42703', message: 'column does not exist' } }
    // PostgREST answers PGRST204 for an unknown column in a write, 42703 in a read.
    if (!pauseMarkMigrated && named.some((c) => PAUSE_COLUMNS.includes(c))) return { data: null, error: { code: patch ? 'PGRST204' : '42703', message: 'column does not exist' } }
    if (!spacePauseMigrated && named.some((c) => SPACE_PAUSE_COLUMNS.includes(c))) return { data: null, error: { code: patch && !filtered.some((c) => SPACE_PAUSE_COLUMNS.includes(c)) ? 'PGRST204' : '42703', message: 'column does not exist' } }
    const hit = cards.filter((r) => filters.every((f) => f(r)))
    if (patch) {
      // member_cards_hold_cap, as the database enforces it when a card goes from off to on.
      if (atCap && patch.active === true && hit.some((r) => !r.active)) return { data: null, error: { code: '23514', message: 'member_card_cap' } }
      // member_cards_replaced_stays_off, as the database enforces it.
      if (hit.some((r) => ({ ...r, ...patch }).replaced_by && ({ ...r, ...patch }).active)) return { data: null, error: { code: '23514', message: 'check' } }
      for (const r of hit) {
        Object.assign(r, patch)
        // member_cards_track_space_pause, as the database enforces it: a card that is on carries no mark.
        if (r.active) r.paused_by_space_at = null
      }
    }
    return { data: hit.map((r) => ({ ...r })), error: null }
  }
  // Self-referencing chain, typed loosely like the untyped admin handle it stands in for.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const b: any = {
    select: (cols = '') => (named.push(...cols.split(',').map((c) => c.trim())), b),
    update: (p: Row) => ((patch = p), named.push(...Object.keys(p)), b),
    eq: (c: string, v: unknown) => (named.push(c), filters.push((r) => r[c] === v), b),
    is: (c: string, v: unknown) => (named.push(c), filters.push((r) => (r[c] ?? null) === v), b),
    not: (c: string, _op: string, v: unknown) => (named.push(c), filtered.push(c), filters.push((r) => (r[c] ?? null) !== v), b),
    in: (c: string, v: unknown[]) => (filters.push((r) => v.includes(r[c])), b),
    order: () => b,
    limit: () => b,
    maybeSingle: async () => {
      const out = run()
      return { ...out, data: out.data?.[0] ?? null }
    },
    then: (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => Promise.resolve(run()).then(res, rej),
  }
  return b
}

vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: query }) }))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => caller }))
vi.mock('@/lib/billing/crew-grants', () => ({ effectiveTierFor: async () => ({ tier: 'free' }) }))
vi.mock('@/lib/devices/store', () => ({ scannerDevicesEnabled: () => true, SCANNER_LIMITS: { cardsPerMember: 5 } }))
vi.mock('@/lib/loyalty/store', () => ({ loyaltyOwnerGate: async (spaceId: string) => spaceId === spaceOwnerOf }))
vi.mock('@/lib/devices/tag-targets', () => ({ searchTagTargets: async () => [] }))

const { setMyCardActive, setSpaceCardActive, listMyCards, listSpaceCards, resolveTappedCard } = await import('./store')
const { setMyCardOn, setSpaceCardOn } = await import('./actions')
const { sha256Hex } = await import('@/lib/devices/credentials')

const card = (id: string, over: Row = {}): Row => ({
  id, profile_id: 'member-1', space_id: null, face_space_id: null, card_number: 7, active: true,
  revoked_at: null, replaced_by: null, created_at: '2026-01-01T00:00:00Z', last_used_at: null, token_hash: 'x', ...over,
})
const row = (id: string) => cards.find((c) => c.id === id)!

beforeEach(() => {
  caller = 'member-1'
  migrated = true
  pauseMarkMigrated = true
  spacePauseMigrated = true
  atCap = false
  spaceOwnerOf = null
  cards = [card('mine')]
})

describe('the member switches their own Frequency card', () => {
  it('off twice, then on twice, lands where the last press said', async () => {
    expect(await setMyCardActive('mine', false)).toBe(true)
    expect(await setMyCardActive('mine', false)).toBe(true)
    expect(row('mine')).toMatchObject({ active: false })
    expect(row('mine').revoked_at).toBeTruthy()
    expect(await setMyCardActive('mine', true)).toBe(true)
    expect(await setMyCardActive('mine', true)).toBe(true)
    expect(row('mine')).toMatchObject({ active: true, revoked_at: null })
  })

  it('says no, and changes nothing, for a signed-out caller or another member', async () => {
    caller = null
    expect(await setMyCardActive('mine', false)).toBe(false)
    caller = 'member-2'
    expect(await setMyCardActive('mine', false)).toBe(false)
    expect(row('mine').active).toBe(true)
  })

  it('cannot switch a replaced card back on (the database refuses)', async () => {
    cards = [card('mine', { active: false, replaced_by: 'new' }), card('new')]
    expect(await setMyCardActive('mine', true)).toBe(false)
    expect(row('mine').active).toBe(false)
  })
})

describe('cards a Space issued stay the Space’s to switch on', () => {
  it('a card the Space revoked cannot be switched back on by its holder', async () => {
    cards = [card('studio', { space_id: 'sample-studio', active: false, revoked_at: '2026-02-01T00:00:00Z' })]
    expect(await setMyCardActive('studio', true)).toBe(false)
    expect(row('studio').active).toBe(false)
  })

  it('the holder can still switch a lost Space check-in card off', async () => {
    cards = [card('studio', { space_id: 'sample-studio' })]
    expect(await setMyCardActive('studio', false)).toBe(true)
    expect(row('studio').active).toBe(false)
  })

  it('a card registered to a Space (its team card) is not the holder’s to switch either way', async () => {
    cards = [card('team', { space_id: 'sample-studio', face_space_id: 'sample-studio' }), card('team-off', { space_id: 'sample-studio', face_space_id: 'sample-studio', active: false })]
    expect(await setMyCardActive('team', false)).toBe(false)
    expect(await setMyCardActive('team-off', true)).toBe(false)
    expect(row('team').active).toBe(true)
    expect(row('team-off').active).toBe(false)
  })
})

describe('the holder’s own switch-off leaves a mark only the holder can leave', () => {
  it('marks a Space-issued card the holder switched off, so that Space can switch it back on', async () => {
    cards = [card('studio', { space_id: 'sample-studio' })]
    expect(await setMyCardActive('studio', false)).toBe(true)
    expect(row('studio').active).toBe(false)
    expect(row('studio').paused_by_holder_at).toBeTruthy()
  })

  it('pressing off on a card the Space already revoked does not turn the revoke into a pause', async () => {
    cards = [card('studio', { space_id: 'sample-studio', active: false, revoked_at: '2026-02-01T00:00:00Z' })]
    expect(await setMyCardActive('studio', false)).toBe(true)   // it is off, as asked
    expect(row('studio').paused_by_holder_at ?? null).toBeNull()
    expect(row('studio').revoked_at).toBe('2026-02-01T00:00:00Z')
  })

  it('still switches a lost card off on a database without the switch-back-on migration', async () => {
    pauseMarkMigrated = false
    cards = [card('studio', { space_id: 'sample-studio' })]
    expect(await setMyCardActive('studio', false)).toBe(true)
    expect(row('studio').active).toBe(false)
    expect(row('studio').paused_by_holder_at ?? null).toBeNull()
  })

  it('the list says which off cards the holder paused, and loads without the migration', async () => {
    cards = [card('paused', { space_id: 'sample-studio', active: false, paused_by_holder_at: '2026-03-01T00:00:00Z' }), card('revoked', { space_id: 'sample-studio', active: false })]
    expect((await listMyCards('member-1')).map((c) => [c.id, c.pausedByHolder])).toEqual([['paused', true], ['revoked', false]])
    pauseMarkMigrated = false
    expect((await listMyCards('member-1')).map((c) => [c.id, c.pausedByHolder])).toEqual([['paused', false], ['revoked', false]])
  })
})

describe('the card cap when a card is switched back on', () => {
  it('the member is told to switch one off first, and the card stays off', async () => {
    cards = [card('mine', { active: false, revoked_at: '2026-02-01T00:00:00Z' })]
    atCap = true
    expect(await setMyCardActive('mine', true)).toBe(false)
    const out = await setMyCardOn('mine', true)
    expect((out as { error: string }).error).toBe('You already have 5 cards switched on. Switch one off first.')
    expect(row('mine').active).toBe(false)
    atCap = false
    expect(await setMyCardOn('mine', true)).toEqual({ data: undefined })
  })

  it('a Space switching one of its team cards on is told the same about that member', async () => {
    spaceOwnerOf = 'sample-studio'
    // Off through the Space's own switch, so it carries the Space's mark (migration 20270402060200).
    cards = [card('team', { space_id: 'sample-studio', face_space_id: 'sample-studio', active: false, paused_by_space_at: '2026-03-01T00:00:00Z' })]
    atCap = true
    const out = await setSpaceCardOn('sample-studio', 'team', true)
    expect((out as { error: string }).error).toBe('This member already has 5 cards switched on here. Switch one off first.')
    expect(row('team').active).toBe(false)
  })
})

describe('a Space’s own team cards', () => {
  it('a card id from another Space reads as a failure, not a silent success', async () => {
    spaceOwnerOf = 'sample-studio'
    cards = [card('theirs', { space_id: 'second-studio', face_space_id: 'second-studio' }), card('ours', { space_id: 'sample-studio', face_space_id: 'sample-studio' })]
    expect(await setSpaceCardActive('sample-studio', 'theirs', false)).toBe(false)
    expect(row('theirs').active).toBe(true)
    expect(await setSpaceCardActive('sample-studio', 'ours', false)).toBe(true)
    expect(await setSpaceCardActive('sample-studio', 'ours', false)).toBe(true)   // pressed twice
    expect(row('ours').active).toBe(false)
  })

  const team = (id: string, over: Row = {}) => card(id, { space_id: 'sample-studio', face_space_id: 'sample-studio', ...over })

  it('the Space switches its own card off and on again: off leaves the Space’s mark, on needs it', async () => {
    spaceOwnerOf = 'sample-studio'
    cards = [team('ours')]
    expect(await setSpaceCardOn('sample-studio', 'ours', false)).toEqual({ data: undefined })
    expect(row('ours')).toMatchObject({ active: false })
    expect(row('ours').paused_by_space_at).toBeTruthy()
    expect(await setSpaceCardOn('sample-studio', 'ours', true)).toEqual({ data: undefined })
    expect(row('ours')).toMatchObject({ active: true, revoked_at: null })
    expect(await setSpaceCardOn('sample-studio', 'ours', true)).toEqual({ data: undefined })   // pressed twice
  })

  it('does not bring back a card that was revoked under Counter scanners, and says why', async () => {
    spaceOwnerOf = 'sample-studio'
    cards = [team('revoked', { active: false, revoked_at: '2026-02-01T00:00:00Z' })]
    const out = await setSpaceCardOn('sample-studio', 'revoked', true)
    expect((out as { error: string }).error).toBe('That card was revoked, so it stays off.')
    expect(row('revoked')).toMatchObject({ active: false, revoked_at: '2026-02-01T00:00:00Z' })
    expect(await setSpaceCardActive('sample-studio', 'revoked', true)).toBe(false)
  })

  it('pressing off on a revoked card does not turn the revoke into a pause', async () => {
    spaceOwnerOf = 'sample-studio'
    cards = [team('revoked', { active: false, revoked_at: '2026-02-01T00:00:00Z' })]
    expect(await setSpaceCardActive('sample-studio', 'revoked', false)).toBe(true)   // it is off, as asked
    expect(row('revoked').paused_by_space_at ?? null).toBeNull()
    expect(row('revoked').revoked_at).toBe('2026-02-01T00:00:00Z')
    expect(await setSpaceCardActive('sample-studio', 'revoked', true)).toBe(false)
  })

  it('someone who is not that Space’s owner changes nothing, on or off', async () => {
    spaceOwnerOf = 'second-studio'
    cards = [team('ours'), team('paused', { active: false, paused_by_space_at: '2026-03-01T00:00:00Z' })]
    expect(await setSpaceCardActive('sample-studio', 'ours', false)).toBe(false)
    expect(await setSpaceCardActive('sample-studio', 'paused', true)).toBe(false)
    expect(row('ours').active).toBe(true)
    expect(row('paused').active).toBe(false)
  })

  it('on a database without the Space pause migration the switch works both ways, as it did', async () => {
    spacePauseMigrated = false
    spaceOwnerOf = 'sample-studio'
    cards = [team('ours')]
    expect(await setSpaceCardActive('sample-studio', 'ours', false)).toBe(true)
    expect(row('ours').active).toBe(false)
    expect(row('ours').paused_by_space_at ?? null).toBeNull()
    expect(await setSpaceCardActive('sample-studio', 'ours', true)).toBe(true)
    expect(row('ours').active).toBe(true)
  })

  it('the Space’s list says which off cards were revoked, and claims nothing without the migration', async () => {
    spaceOwnerOf = 'sample-studio'
    cards = [team('on'), team('paused', { active: false, paused_by_space_at: '2026-03-01T00:00:00Z' }), team('revoked', { active: false }), team('old', { active: false, replaced_by: 'on' })]
    expect((await listSpaceCards('sample-studio')).map((c) => [c.id, c.revokedBySpace])).toEqual([['on', false], ['paused', false], ['revoked', true], ['old', false]])
    spacePauseMigrated = false
    expect((await listSpaceCards('sample-studio')).map((c) => [c.id, c.revokedBySpace])).toEqual([['on', false], ['paused', false], ['revoked', false], ['old', false]])
  })
})

describe('the member’s card list', () => {
  it('marks a replaced card and a Space-issued card, and leaves Space team cards out', async () => {
    cards = [
      card('old', { active: false, replaced_by: 'new' }),
      card('new'),
      card('studio', { space_id: 'sample-studio' }),
      card('team', { space_id: 'sample-studio', face_space_id: 'sample-studio' }),
    ]
    const list = await listMyCards('member-1')
    expect(list.map((c) => [c.id, c.replaced, c.spaceIssued])).toEqual([
      ['old', true, false],
      ['new', false, false],
      ['studio', false, true],
    ])
  })

  it('still lists the cards when the replacement migration is not applied', async () => {
    migrated = false
    const list = await listMyCards('member-1')
    expect(list.map((c) => [c.id, c.replaced])).toEqual([['mine', false]])
  })
})

describe('what a tap resolves', () => {
  it('a card that is off (lost, or replaced) resolves to nothing', async () => {
    const token = 'A'.repeat(32)
    const { normalizeCardToken } = await import('@/lib/devices/credentials')
    const usable = normalizeCardToken(token)
    if (!usable) throw new Error('test token is not a valid card token')
    cards = [card('old', { token_hash: sha256Hex(usable), active: false, replaced_by: 'new' })]
    expect(await resolveTappedCard(token)).toBeNull()
  })
})
