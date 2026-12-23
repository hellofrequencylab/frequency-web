import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// Device Studio: a staff console card that was started and not finished (a reload, a second tab). The
// link is returned once and only its hash is stored, so the staffer who started the card either
// FINISHES it (the same row, a new link) or ABANDONS it. The server actions are called DIRECTLY here
// by every kind of caller.
//
// MOCKED: the session and the database, an in-memory stand-in that really applies the filters each
// query sends, refuses a second unfinished card like the index in migration 20270402130200, and can
// be told that migration is not applied. The gate (consoleStaffGate) and the store are the real ones.
// Two consoles at the same moment, and the index itself, are proven on real PostgreSQL in
// test/local-db/device_console_unfinished.py. SIMULATION: no board, chip, reader or cable is involved.

type Row = Record<string, unknown>
let cards: Row[]
let migrated: boolean
/** Make the next card insert lose to another console: the index refuses it though the read before saw nothing. */
let loseTheRace: boolean
let viewer: { id: string; webRole: 'none' | 'admin' | 'janitor' } | null
/** The real role behind a "view as" preview. */
let realRole: 'none' | 'admin' | 'janitor'
let seq = 0
const rpc = vi.fn(async () => ({ data: ++seq as unknown, error: null as unknown }))

const PEOPLE = [
  { id: 'local-member', display_name: 'Local Member', handle: 'local-member' },
  { id: 'second-member', display_name: 'Second Member', handle: 'second-member' },
]
const SPACES = [{ id: 'space-sample-studio', name: 'Sample Studio', brand_name: null }]
const unfinished = (r: Row) => r.console_minted_by && r.active && !r.uid_hash && !r.last_used_at && !r.issued_by

function query(table: string) {
  const filters: ((r: Row) => boolean)[] = []
  const named: string[] = []
  let op: 'select' | 'update' | 'insert' | 'delete' = 'select'
  let patch: Row = {}
  let counting = false
  const run = () => {
    if (table === 'profiles') return { data: PEOPLE.filter((r) => filters.every((f) => f(r))), error: null }
    if (table === 'spaces') return { data: SPACES.filter((r) => filters.every((f) => f(r))), error: null }
    if (table !== 'member_cards') return { data: [], error: null }
    if (!migrated && named.includes('console_minted_by')) return { data: null, error: { code: '42703', message: 'column member_cards.console_minted_by does not exist' } }
    if (op === 'insert') {
      if (!migrated && 'console_minted_by' in patch) return { data: null, error: { code: 'PGRST204', message: "Could not find the 'console_minted_by' column of 'member_cards' in the schema cache" } }
      const clash = cards.some((r) => unfinished(r) && r.console_minted_by === patch.console_minted_by && r.profile_id === patch.profile_id && (r.space_id ?? null) === (patch.space_id ?? null))
      if (patch.console_minted_by && (clash || loseTheRace)) {
        loseTheRace = false
        return { data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint "member_cards_one_unfinished_console_idx"' } }
      }
      const row = { id: `card-${cards.length + 1}-${seq}`, active: true, uid_hash: null, last_used_at: null, created_at: `2026-12-21T10:00:0${cards.length}Z`, ...patch }
      cards.push(row)
      return { data: [{ ...row }], error: null }
    }
    const hit = cards.filter((r) => filters.every((f) => f(r)))
    if (op === 'update') for (const r of hit) Object.assign(r, patch)
    if (op === 'delete') cards = cards.filter((r) => !hit.includes(r))
    return { data: hit.map((r) => ({ ...r })), count: counting ? hit.length : null, error: null }
  }
  // Self-referencing chain, typed loosely like the untyped admin handle it stands in for.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const b: any = {
    select: (_cols?: string, opts?: { count?: string }) => ((counting = !!opts?.count), b),
    update: (p: Row) => ((op = 'update'), (patch = p), b),
    insert: (p: Row) => ((op = 'insert'), (patch = p), b),
    delete: () => ((op = 'delete'), b),
    eq: (c: string, v: unknown) => (named.push(c), filters.push((r) => r[c] === v), b),
    is: (c: string, v: unknown) => (named.push(c), filters.push((r) => (r[c] ?? null) === v), b),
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
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: query, rpc }) }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => viewer, getRealCallerWebRole: async () => realRole }))
vi.mock('@/lib/admin/audit', () => ({ logAdminAction: vi.fn() }))
vi.mock('@/lib/spaces/store', () => ({ getSpaceById: async (id: string) => ({ id, slug: 'sample-studio', ownerProfileId: 'local-member' }) }))
vi.mock('@/lib/spaces/membership', () => ({ getSpaceMembership: async () => ({ status: 'active', role: 'moderator' }) }))
vi.mock('@/lib/spaces/entitlements', () => ({ getSpaceCapabilities: async () => ({}) }))
vi.mock('@/lib/spaces/functions', () => ({ spaceFunctionAccess: () => false }))
vi.mock('@/lib/member-cards/store', () => ({ isCrewMember: async () => true }))
vi.mock('./badges', () => ({ closeBadgeRequestForCard: vi.fn(async () => {}) }))

process.env.SCANNER_DEVICES_ENABLED = 'true'
// An invented value for this test run only, so the chip id can be hashed. Not a real secret.
process.env.UNSUBSCRIBE_SECRET = 'invented-for-this-test-only'

const { startConsoleCard, finishConsoleCard, cancelConsoleCard, unfinishedConsoleCards, resumeUnfinishedCard, abandonUnfinishedCard } = await import('./actions')

const STUDIO = 'space-sample-studio'
const STAFF = { id: 'sample-staffer', webRole: 'admin' as const }
const STAFF2 = { id: 'second-staffer', webRole: 'janitor' as const }
const MEMBER = { id: 'local-member', webRole: 'none' as const }
const UID = '04A1B2C3D4E5F6'
const sha = (s: string) => createHash('sha256').update(s).digest('hex')
const tokenOf = (url: string) => url.split('/c/')[1]!
type Ok<T> = { data: T }
const data = <T,>(out: unknown): T => {
  expect(out).not.toHaveProperty('error')
  return (out as Ok<T>).data
}
const error = (out: unknown): string => {
  expect(out).toHaveProperty('error')
  return (out as { error: string }).error
}
type Minted = { cardId: string; spaceId: string | null; url: string; memberName: string; printed: string }
type Listed = { cards: { cardId: string; spaceId: string | null; spaceName: string | null; memberName: string; memberHandle: string | null; printed: string; startedAt: string }[] }
const start = async (kind: 'member' | 'space' = 'member', handle = '@local-member') => startConsoleCard(kind, kind === 'space' ? STUDIO : null, handle)
const listed = async () => data<Listed>(await unfinishedConsoleCards()).cards

beforeEach(() => {
  cards = []
  migrated = true
  loseTheRace = false
  viewer = STAFF
  realRole = 'admin'
  seq = 41
  rpc.mockClear()
})

describe('starting the same card again', () => {
  it('a console card carries the staffer who started it, and nothing but the hash of its link', async () => {
    const minted = data<Minted>(await start())
    expect(cards).toHaveLength(1)
    expect(cards[0]).toMatchObject({ console_minted_by: 'sample-staffer', profile_id: 'local-member', space_id: null, issued_by: null, token_hash: sha(tokenOf(minted.url)) })
    // Nothing more sensitive than before: the link and its token are in no column.
    const stored = JSON.stringify(cards)
    expect(stored).not.toContain(tokenOf(minted.url))
    expect(stored).not.toContain('/c/')
    expect(Object.keys(cards[0]!).sort()).toEqual(['active', 'card_number', 'console_minted_by', 'created_at', 'face_space_id', 'id', 'issued_by', 'last_used_at', 'profile_id', 'space_id', 'token_hash', 'uid_hash'])
  })

  it('after a reload the same staffer is refused a second card for the same member, and no card number is used up', async () => {
    data<Minted>(await start())
    rpc.mockClear()
    expect(error(await start())).toContain('never finished')
    expect(cards).toHaveLength(1)
    expect(rpc).not.toHaveBeenCalled()
  })

  it('a second console that asks at the same moment is refused by the database and reads the same answer', async () => {
    loseTheRace = true
    expect(error(await start())).toContain('never finished')
    expect(cards).toHaveLength(0)
  })

  it('another scope, another member and another staffer are not held up', async () => {
    data<Minted>(await start())
    data<Minted>(await start('space'))
    data<Minted>(await start('member', '@second-member'))
    viewer = STAFF2
    data<Minted>(await start())
    expect(cards).toHaveLength(4)
    expect(error(await start('space').then(() => start('space')))).toContain('this Space card')
    expect(cards).toHaveLength(5)
  })

  it('once the card is locked to its chip the staffer can write the member another', async () => {
    const first = data<Minted>(await start())
    expect(await finishConsoleCard(null, first.cardId, UID, first.url)).toEqual({ data: undefined })
    data<Minted>(await start())
    expect(cards).toHaveLength(2)
  })
})

describe('the list of unfinished cards', () => {
  it('shows the staffer their own unfinished cards, oldest first, with no link, token or hash in the answer', async () => {
    const a = data<Minted>(await start())
    const b = data<Minted>(await start('space'))
    const got = await listed()
    expect(got.map((c) => c.cardId)).toEqual([a.cardId, b.cardId])
    expect(got[0]).toMatchObject({ spaceId: null, spaceName: null, memberName: 'Local Member', memberHandle: 'local-member' })
    expect(got[1]).toMatchObject({ spaceId: STUDIO, spaceName: 'Sample Studio' })
    expect(got[0]!.printed).toContain('0042')
    const sent = JSON.stringify(got)
    for (const card of [a, b]) {
      expect(sent).not.toContain(tokenOf(card.url))
      expect(sent).not.toContain(sha(tokenOf(card.url)))
    }
    expect(Object.keys(got[0]!).sort()).toEqual(['cardId', 'memberHandle', 'memberName', 'printed', 'spaceId', 'spaceName', 'startedAt'])
  })

  it('leaves out a locked card, a tapped card, a card that was switched off, a scanner-issued card and an older card with no staffer on it', async () => {
    for (const handle of ['@local-member', '@second-member']) data<Minted>(await start('member', handle))
    data<Minted>(await start('space'))
    cards[0]!.uid_hash = sha('chip')
    cards[1]!.last_used_at = '2026-12-21T11:00:00Z'
    cards[2]!.active = false
    cards.push({ id: 'scanner-issued', profile_id: 'local-member', space_id: STUDIO, active: true, uid_hash: null, last_used_at: null, issued_by: 'scanner-1', console_minted_by: 'sample-staffer' })
    cards.push({ id: 'older', profile_id: 'local-member', space_id: null, active: true, uid_hash: null, last_used_at: null, issued_by: null })
    expect(await listed()).toEqual([])
  })

  it('never shows one staffer another staffer’s card', async () => {
    data<Minted>(await start())
    viewer = STAFF2
    expect(await listed()).toEqual([])
  })

  it.each([
    ['signed out', null, 'none' as const],
    ['a member', MEMBER, 'none' as const],
    ['a staffer previewing as a member (view as)', MEMBER, 'admin' as const],
  ])('is empty for %s', async (_who, who, real) => {
    data<Minted>(await start())
    viewer = who
    realRole = real
    expect(await listed()).toEqual([])
  })
})

describe('finishing an unfinished card after a reload', () => {
  it('gives the same card a new link: one row, the same number, and the old link is dead', async () => {
    const first = data<Minted>(await start())
    const again = data<Minted>(await resumeUnfinishedCard(null, first.cardId))
    expect(cards).toHaveLength(1)
    expect(again).toMatchObject({ cardId: first.cardId, spaceId: null, memberName: 'Local Member', printed: first.printed })
    expect(again.url).not.toBe(first.url)
    expect(cards[0]!.token_hash).toBe(sha(tokenOf(again.url)))
    expect(JSON.stringify(cards)).not.toContain(tokenOf(again.url))
  })

  it('the console that still holds the old link locks nothing and deletes nothing, and is told why', async () => {
    const first = data<Minted>(await start())
    const again = data<Minted>(await resumeUnfinishedCard(null, first.cardId))
    expect(error(await finishConsoleCard(null, first.cardId, UID, first.url))).toContain('taken over from another console')
    expect(cards[0]!.uid_hash).toBeNull()
    await cancelConsoleCard(null, first.cardId, first.url)
    expect(cards).toHaveLength(1)
    // The console with the current link finishes it, and a resend after a lost reply is still fine.
    expect(await finishConsoleCard(null, again.cardId, UID, again.url)).toEqual({ data: undefined })
    expect(await finishConsoleCard(null, again.cardId, UID, again.url)).toEqual({ data: undefined })
    expect(cards).toHaveLength(1)
    expect(cards[0]!.uid_hash).not.toBeNull()
    expect(await listed()).toEqual([])
  })

  it('a link that is not a card link locks nothing', async () => {
    const first = data<Minted>(await start())
    for (const bad of ['', 'https://elsewhere.example.test/c/abcdefghijklmnopqrstuv', 42, `${first.url.split('/c/')[0]}/c/!!`]) {
      expect(error(await finishConsoleCard(null, first.cardId, UID, bad))).toContain('could not be locked')
      expect(error(await cancelConsoleCard(null, first.cardId, bad))).toContain('Could not clear')
    }
    expect(cards).toHaveLength(1)
    expect(cards[0]!.uid_hash).toBeNull()
  })

  it('is refused for a card that is locked, tapped, switched off, gone, in another scope or someone else’s, and nothing changes', async () => {
    const first = data<Minted>(await start())
    const before = cards[0]!.token_hash
    expect(error(await resumeUnfinishedCard(STUDIO, first.cardId))).toContain('no longer unfinished')
    expect(error(await resumeUnfinishedCard(null, 'card-nowhere'))).toContain('no longer unfinished')
    viewer = STAFF2
    realRole = 'janitor'
    expect(error(await resumeUnfinishedCard(null, first.cardId))).toContain('no longer unfinished')
    viewer = STAFF
    for (const change of [{ uid_hash: sha('chip') }, { last_used_at: '2026-12-21T11:00:00Z' }, { active: false }]) {
      const keep = { ...cards[0]! }
      Object.assign(cards[0]!, change)
      expect(error(await resumeUnfinishedCard(null, first.cardId))).toContain('no longer unfinished')
      cards[0] = keep
    }
    expect(cards[0]!.token_hash).toBe(before)
    expect(error(await resumeUnfinishedCard(null, 7))).toContain('Choose the unfinished card')
  })

  it.each([
    ['signed out', null, 'none' as const, 'sign-in ran out'],
    ['a member', MEMBER, 'none' as const, 'Only Frequency staff'],
    ['a staffer previewing as a member (view as)', MEMBER, 'admin' as const, 'previewing'],
  ])('is refused for %s and the link is not changed', async (_who, who, real, says) => {
    const first = data<Minted>(await start())
    const before = cards[0]!.token_hash
    viewer = who
    realRole = real
    expect(error(await resumeUnfinishedCard(null, first.cardId))).toContain(says)
    expect(cards[0]!.token_hash).toBe(before)
  })
})

describe('abandoning an unfinished card', () => {
  it('deletes it, a second press is fine, and the next card is a first card', async () => {
    const first = data<Minted>(await start())
    expect(await abandonUnfinishedCard(null, first.cardId)).toEqual({ data: undefined })
    expect(cards).toHaveLength(0)
    expect(await abandonUnfinishedCard(null, first.cardId)).toEqual({ data: undefined })
    data<Minted>(await start())
    expect(cards).toHaveLength(1)
  })

  it('a console that was finishing the abandoned card locks nothing', async () => {
    const first = data<Minted>(await start())
    const again = data<Minted>(await resumeUnfinishedCard(null, first.cardId))
    await abandonUnfinishedCard(null, first.cardId)
    expect(error(await finishConsoleCard(null, again.cardId, UID, again.url))).toContain('taken over')
    expect(cards).toHaveLength(0)
  })

  it('never deletes a locked card, a tapped card, another staffer’s card or a card in another scope', async () => {
    const first = data<Minted>(await start())
    await abandonUnfinishedCard(STUDIO, first.cardId)
    viewer = STAFF2
    await abandonUnfinishedCard(null, first.cardId)
    viewer = STAFF
    cards[0]!.last_used_at = '2026-12-21T11:00:00Z'
    await abandonUnfinishedCard(null, first.cardId)
    cards[0]!.last_used_at = null
    cards[0]!.uid_hash = sha('chip')
    await abandonUnfinishedCard(null, first.cardId)
    expect(cards).toHaveLength(1)
  })

  it.each([
    ['signed out', null, 'none' as const, 'sign-in ran out'],
    ['a member', MEMBER, 'none' as const, 'Only Frequency staff'],
    ['a staffer previewing as a member (view as)', MEMBER, 'admin' as const, 'previewing'],
  ])('is refused for %s and the card stays', async (_who, who, real, says) => {
    const first = data<Minted>(await start())
    viewer = who
    realRole = real
    expect(error(await abandonUnfinishedCard(null, first.cardId))).toContain(says)
    expect(cards).toHaveLength(1)
  })
})

describe('a database without migration 20270402130200', () => {
  beforeEach(() => {
    migrated = false
  })

  it('the console writes cards exactly as before: no staffer on the row, no refusal', async () => {
    const a = data<Minted>(await start())
    const b = data<Minted>(await start())
    expect(cards).toHaveLength(2)
    expect(cards.every((c) => !('console_minted_by' in c))).toBe(true)
    expect(await finishConsoleCard(null, a.cardId, UID, a.url)).toEqual({ data: undefined })
    await cancelConsoleCard(null, b.cardId, b.url)
    expect(cards).toHaveLength(1)
  })

  it('the list is empty and finishing or abandoning changes nothing', async () => {
    const a = data<Minted>(await start())
    expect(await listed()).toEqual([])
    expect(error(await resumeUnfinishedCard(null, a.cardId))).toContain('Could not pick that card up')
    expect(error(await abandonUnfinishedCard(null, a.cardId))).toContain('Could not abandon')
    expect(cards).toHaveLength(1)
  })
})

describe('nothing more sensitive is kept than before', () => {
  it('the console page keeps no link in the browser: no storage, cookie or address-bar write in its source', () => {
    const src = readFileSync(join(process.cwd(), 'components/spaces/loyalty/cyberunicorn-console.tsx'), 'utf8')
    for (const store of ['localStorage', 'sessionStorage', 'indexedDB', 'document.cookie', 'history.replaceState', 'history.pushState']) {
      expect(src.includes(store), store).toBe(false)
    }
  })
})
