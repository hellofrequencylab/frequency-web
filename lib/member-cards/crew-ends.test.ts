import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// Membership Card: what happens to a member's cards when Crew ends (Path A's allowance answer 7,
// "Downgrades"). The rule: cards already issued keep working and keep the last destination saved; the
// digital card stays; getting a card, or one more card, stops; a card that is lost, revoked or switched
// off stays off; and switching one back on stays inside the cap.
//
// MOCKED: the session, the tier (lib/billing/crew-grants, Path A's boundary: this file only flips its
// answer between 'crew' and 'free'), and the database, an in-memory stand-in that really applies the
// filters each query sends. The cap and "a replaced card stays off" are database rules, stood in for
// here and proven on real PostgreSQL in test/local-db/device_card_cap_switch_on.py and
// card_lifecycle.py. No card, chip or phone is involved.

type Row = Record<string, unknown>
let tables: Record<string, Row[]>
let tier: 'crew' | 'free'
let viewer: { id: string; webRole: 'none' | 'admin' } | null
let atCap = false
const writes: string[] = []

function query(table: string) {
  const filters: ((r: Row) => boolean)[] = []
  let op: 'select' | 'update' | 'insert' | 'delete' = 'select'
  let patch: Row | null = null
  let counting = false
  const run = () => {
    const rows = (tables[table] ??= [])
    if (op === 'insert') {
      writes.push(`${table}.insert`)
      const row = { id: `${table}-${rows.length + 1}`, active: true, ...patch }
      rows.push(row)
      return { data: [{ ...row }], error: null }
    }
    const hit = rows.filter((r) => filters.every((f) => f(r)))
    if (op === 'update') {
      writes.push(`${table}.update`)
      // member_cards_hold_cap, as the database enforces it when a card goes from off to on.
      if (table === 'member_cards' && atCap && patch!.active === true && hit.some((r) => !r.active)) return { data: null, error: { code: '23514', message: 'member_card_cap' } }
      // member_cards_replaced_stays_off, as the database enforces it.
      if (table === 'member_cards' && hit.some((r) => ({ ...r, ...patch }).replaced_by && ({ ...r, ...patch }).active)) return { data: null, error: { code: '23514', message: 'check' } }
      for (const r of hit) Object.assign(r, patch)
    }
    if (op === 'delete') writes.push(`${table}.delete`)
    return { data: hit.map((r) => ({ ...r })), count: counting ? hit.length : null, error: null }
  }
  // Self-referencing chain, typed loosely like the untyped admin handle it stands in for.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const b: any = {
    select: (_cols?: string, opts?: { count?: string }) => ((counting = !!opts?.count), b),
    update: (p: Row) => ((op = 'update'), (patch = p), b),
    insert: (p: Row) => ((op = 'insert'), (patch = p), b),
    delete: () => ((op = 'delete'), b),
    eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), b),
    is: (c: string, v: unknown) => (filters.push((r) => (r[c] ?? null) === v), b),
    not: (c: string, _o: string, v: unknown) => (filters.push((r) => (r[c] ?? null) !== v), b),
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
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: query, rpc: async () => ({ data: 43, error: null }) }) }))
vi.mock('@/lib/auth', () => ({
  getMyProfileId: async () => viewer?.id ?? null,
  getCallerProfile: async () => viewer,
  getRealCallerWebRole: async () => viewer?.webRole ?? 'none',
}))
// Path A's boundary. The real function reads the Stripe column and the Crew grants; here it is the switch under test.
vi.mock('@/lib/billing/crew-grants', () => ({ effectiveTierFor: async () => ({ tier }) }))
vi.mock('@/lib/admin/audit', () => ({ logAdminAction: vi.fn() }))
vi.mock('@/lib/spaces/store', () => ({ getSpaceById: async () => null, loadRootSpaceId: async () => 'root-space' }))
vi.mock('@/lib/spaces/membership', () => ({ getSpaceMembership: async () => null }))
vi.mock('@/lib/spaces/entitlements', () => ({ getSpaceCapabilities: async () => ({}) }))
vi.mock('@/lib/spaces/functions', () => ({ spaceFunctionAccess: () => false }))
vi.mock('@/lib/loyalty/store', () => ({ loyaltyOwnerGate: async () => false }))
vi.mock('@/lib/devices/tag-targets', () => ({ searchTagTargets: async () => [] }))

process.env.SCANNER_DEVICES_ENABLED = 'true'

const { isCrewMember, listMyCards, readMemberFace, resolveTappedCard } = await import('./store')
const { saveMyCardFace, setMyCardOn } = await import('./actions')
const { issueCardFromConsole } = await import('@/lib/devices/store')
const { normalizeCardToken, sha256Hex } = await import('@/lib/devices/credentials')
const { requestMemberCard } = await import('@/app/(main)/crew/card/actions')

const TOKEN = normalizeCardToken('A'.repeat(32))!
const card = (id: string, over: Row = {}): Row => ({
  id, profile_id: 'local-member', space_id: null, face_space_id: null, card_number: 42, active: true, revoked_at: null,
  replaced_by: null, created_at: '2026-01-01T00:00:00Z', last_used_at: null, token_hash: `hash-${id}`, ...over,
})
const row = (id: string) => tables.member_cards!.find((c) => c.id === id)!

beforeEach(() => {
  tier = 'free'   // Crew has ended.
  viewer = { id: 'local-member', webRole: 'none' }
  atCap = false
  writes.length = 0
  tables = {
    profiles: [{ id: 'local-member', handle: 'local-member', display_name: 'Local Member', membership_tier: null }],
    member_cards: [card('live', { token_hash: sha256Hex(TOKEN) }), card('lost', { active: false, revoked_at: '2026-06-01T00:00:00Z' }), card('old', { active: false, replaced_by: 'live' })],
    card_faces: [{ id: 'face-1', profile_id: 'local-member', mode: 'link', link_url: 'https://example.test/menu', show_phone: false, show_email: false, show_links: true, swap_back: false, paused: false }],
    badge_requests: [],
  }
})

describe('the test stands where it says: Crew has ended', () => {
  it('the member reads as not on Crew, and as on Crew again when the tier comes back', async () => {
    expect(await isCrewMember('local-member')).toBe(false)
    tier = 'crew'
    expect(await isCrewMember('local-member')).toBe(true)
  })
})

describe('what an issued card keeps after Crew ends', () => {
  it('a tap still resolves the card, and it opens the last destination the member saved', async () => {
    const tapped = await resolveTappedCard('A'.repeat(32))
    expect(tapped).toMatchObject({ cardId: 'live', holderProfileId: 'local-member', owner: { kind: 'member', handle: 'local-member' } })
    expect(tapped!.face).toMatchObject({ mode: 'link', linkUrl: 'https://example.test/menu', paused: false })
    expect(writes).toEqual([])
  })

  it('the member still sees every card they hold, on or off, with the same face', async () => {
    expect((await listMyCards('local-member')).map((c) => [c.id, c.active, c.replaced])).toEqual([['live', true, false], ['lost', false, false], ['old', false, true]])
    expect(await readMemberFace('local-member')).toMatchObject({ mode: 'link', linkUrl: 'https://example.test/menu' })
  })

  it('ending Crew and getting it back writes nothing to a card: the same rows read the same either side', async () => {
    const before = JSON.stringify(tables.member_cards)
    await isCrewMember('local-member')
    tier = 'crew'
    await isCrewMember('local-member')
    await listMyCards('local-member')
    tier = 'free'
    await listMyCards('local-member')
    expect(JSON.stringify(tables.member_cards)).toBe(before)
    expect(writes).toEqual([])
  })

  it('the member can still switch a card off, so a card lost after Crew ended can be stopped', async () => {
    expect(await setMyCardOn('live', false)).toEqual({ data: undefined })
    expect(row('live').active).toBe(false)
    expect(await resolveTappedCard('A'.repeat(32))).toBeNull()
  })
})

describe('what stops when Crew ends', () => {
  it('asking for a card is refused and files nothing', async () => {
    tables.member_cards = []
    expect(await requestMemberCard()).toEqual({ error: 'Member cards come with Crew.' })
    expect(writes).toEqual([])
    expect(tables.badge_requests).toEqual([])
  })

  it('one more card is refused at the staff console too, even for a request filed while still on Crew', async () => {
    tier = 'crew'
    tables.member_cards = []
    expect(await requestMemberCard()).toEqual({ data: undefined })
    expect(tables.badge_requests).toHaveLength(1)
    tier = 'free'   // Crew ends before staff write the card.
    viewer = { id: 'staff-1', webRole: 'admin' }
    writes.length = 0
    expect(await issueCardFromConsole('member', null, 'local-member')).toEqual({ ok: false, reason: 'not_crew' })
    expect(writes).toEqual([])
    expect(tables.member_cards).toEqual([])
  })

  it('an extra card for a lapsed member who already holds one is refused the same way', async () => {
    viewer = { id: 'staff-1', webRole: 'admin' }
    expect(await issueCardFromConsole('member', null, 'local-member')).toEqual({ ok: false, reason: 'not_crew' })
    expect(tables.member_cards).toHaveLength(3)
  })

  it('the same console write goes through again once the member is back on Crew', async () => {
    tier = 'crew'
    viewer = { id: 'staff-1', webRole: 'admin' }
    expect(await issueCardFromConsole('member', null, 'local-member')).toMatchObject({ ok: true, overridden: [] })
    expect(tables.member_cards).toHaveLength(4)
  })
})

describe('a card that is off stays off', () => {
  it('losing Crew and regaining it switches nothing on: the lost card and the replaced card are still off', async () => {
    tier = 'crew'
    await listMyCards('local-member')
    expect(row('lost').active).toBe(false)
    expect(row('old').active).toBe(false)
    expect(await resolveTappedCard('A'.repeat(32))).toMatchObject({ cardId: 'live' })
  })

  it('a replaced card cannot be switched back on, Crew or not', async () => {
    for (const t of ['free', 'crew'] as const) {
      tier = t
      expect(await setMyCardOn('old', true)).toEqual({ error: 'Could not change that card.' })
      expect(row('old').active).toBe(false)
    }
  })

  it('a card a Space revoked cannot be switched back on by its holder, Crew or not', async () => {
    tables.member_cards!.push(card('studio', { space_id: 'sample-studio', active: false, revoked_at: '2026-06-01T00:00:00Z' }))
    for (const t of ['free', 'crew'] as const) {
      tier = t
      expect(await setMyCardOn('studio', true)).toEqual({ error: 'Could not change that card.' })
      expect(row('studio').active).toBe(false)
    }
  })

  it('switching the member’s own paused card back on stays inside the cap, Crew or not', async () => {
    atCap = true
    for (const t of ['free', 'crew'] as const) {
      tier = t
      expect(await setMyCardOn('lost', true)).toEqual({ error: 'You already have 5 cards switched on. Switch one off first.' })
      expect(row('lost').active).toBe(false)
    }
  })

  // An earlier owner ruling (LIVE-1282): holding and controlling a card needs no tier. So a lapsed member
  // may bring back their OWN paused Frequency-wide card and re-point it, inside the cap. If answer 7 is
  // meant to stop that too, this is the test that changes.
  it('a lapsed member can still bring back their own paused card and change where it opens (LIVE-1282)', async () => {
    expect(await setMyCardOn('lost', true)).toEqual({ data: undefined })
    expect(row('lost').active).toBe(true)
    const saved = await saveMyCardFace({ mode: 'page', linkUrl: null, showPhone: false, showEmail: false, showLinks: true, swapBack: false, paused: false })
    expect(saved).toMatchObject({ data: { mode: 'page' } })
  })
})

describe('nothing outside the card code can change a card', () => {
  it('no billing, tier or webhook code names the card tables or the card functions', () => {
    const root = join(__dirname, '..', '..')
    const touching: string[] = []
    const walk = (dir: string) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name)
        if (e.isDirectory()) walk(p)
        else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) && e.name !== 'database.types.ts') {
          // Whitespace is dropped first, so a chained call split over lines still matches.
          const src = readFileSync(p, 'utf8').replace(/\s+/g, '')
          if (/from\('(member_cards|card_faces)'\)|rpc\('(replace_member_card|space_switch_member_card_on)'/.test(src)) touching.push(p.slice(root.length + 1))
        }
      }
    }
    for (const top of ['app', 'components', 'lib']) walk(join(root, top))
    // Every reader and writer of a card lives in the card and device libraries. A tier change (Stripe
    // webhook, Crew grant, downgrade) therefore cannot switch a card on or off, or move its destination.
    expect(touching.sort()).toEqual(['lib/devices/badges.ts', 'lib/devices/store.ts', 'lib/member-cards/staff-actions.ts', 'lib/member-cards/store.ts'])
  })
})
