import { beforeEach, describe, expect, it, vi } from 'vitest'

// Membership Card, owner decision 6A: a Space switches back on a card its holder switched off. The
// action is called DIRECTLY here (no page, no button) by every kind of caller. The gate under test is
// the real scannerOwnerGate, read again on every call. MOCKED: the session, the Space seats and the
// database (a recorder), so this proves WHO reaches the database and what each answer says. What the
// database then does (the right Space only, never a revoked or replaced card, the cap, two staff at
// once) is proven on real PostgreSQL in test/local-db/card_space_switch_on.py.

const STUDIO = 'space-sample-studio'
const SECOND = 'space-second-studio'
const CARD = '00000000-0000-4000-8000-000000000001'

/** The caller's session, as lib/auth resolves it on each request. */
let viewer: { id: string; webRole: 'none' | 'admin' | 'janitor' } | null
/** Space seats right now: seats[spaceId][profileId] = role. Changing it is "the role was removed". */
let seats: Record<string, Record<string, string>>
const rpc = vi.fn(async (_fn: string, _args: unknown) => ({ data: 'ok' as unknown, error: null as unknown }))
const from = vi.fn()
const revalidatePath = vi.fn()

vi.mock('server-only', () => ({}))
vi.mock('next/cache', () => ({ revalidatePath: (p: string) => revalidatePath(p) }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from, rpc }) }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => viewer, getRealCallerWebRole: async () => viewer?.webRole ?? 'none' }))
vi.mock('@/lib/admin/audit', () => ({ logAdminAction: vi.fn() }))
vi.mock('@/lib/spaces/store', () => ({
  getSpaceById: async (id: string) => (id === STUDIO || id === SECOND ? { id, slug: id === STUDIO ? 'sample-studio' : 'second-studio', ownerProfileId: null } : null),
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

process.env.SCANNER_DEVICES_ENABLED = 'true'

const { switchCardBackOn } = await import('./actions')
const { SCANNER_LIMITS } = await import('./store')

const refused = (out: unknown) => !!out && typeof out === 'object' && 'error' in out

beforeEach(() => {
  viewer = { id: 'studio-staff', webRole: 'none' }
  seats = { [STUDIO]: { 'studio-staff': 'moderator', 'studio-viewer': 'viewer' }, [SECOND]: { 'second-staff': 'owner' } }
  rpc.mockClear()
  rpc.mockResolvedValue({ data: 'ok', error: null })
  from.mockClear()
  revalidatePath.mockClear()
})

describe('who may switch a Space card back on', () => {
  it('the Space’s own staffer with the check-in role: one database call, naming the Space and the staffer', async () => {
    expect(await switchCardBackOn(STUDIO, CARD)).toEqual({ data: undefined })
    expect(rpc).toHaveBeenCalledTimes(1)
    expect(rpc).toHaveBeenCalledWith('space_switch_member_card_on', { p_card: CARD, p_space: STUDIO, p_actor: 'studio-staff' })
    expect(from).not.toHaveBeenCalled()
    expect(revalidatePath).toHaveBeenCalledWith('/spaces/sample-studio/settings')
  })

  it.each([
    ['signed out', null],
    ['the card’s holder, a member with no seat', { id: 'local-member', webRole: 'none' as const }],
    ['a viewer on the Space’s team (below the check-in role)', { id: 'studio-viewer', webRole: 'none' as const }],
    ['the owner of a second Space', { id: 'second-staff', webRole: 'none' as const }],
    ['platform staff with no seat at the Space (they may look, not write)', { id: 'janitor-1', webRole: 'janitor' as const }],
  ])('is refused for %s, and the database is never called', async (_who, who) => {
    viewer = who
    const out = await switchCardBackOn(STUDIO, CARD)
    expect(refused(out)).toBe(true)
    expect((out as { error: string }).error).toContain('Only this Space’s team')
    expect(rpc).not.toHaveBeenCalled()
    expect(from).not.toHaveBeenCalled()
  })

  it('a second Space’s owner naming their own Space reaches the database only as their own Space', async () => {
    viewer = { id: 'second-staff', webRole: 'none' }
    rpc.mockResolvedValueOnce({ data: 'not_found', error: null })   // what the database answers for another Space's card
    const out = await switchCardBackOn(SECOND, CARD)
    expect(rpc).toHaveBeenCalledWith('space_switch_member_card_on', { p_card: CARD, p_space: SECOND, p_actor: 'second-staff' })
    expect((out as { error: string }).error).toContain('not one of this Space’s cards')
  })

  it('works, then is refused once the staffer’s role is removed with the page still open', async () => {
    expect(refused(await switchCardBackOn(STUDIO, CARD))).toBe(false)
    rpc.mockClear()
    delete seats[STUDIO]!['studio-staff']
    expect(refused(await switchCardBackOn(STUDIO, CARD))).toBe(true)
    seats[STUDIO]!['studio-staff'] = 'viewer'   // or lowered below the check-in role
    expect(refused(await switchCardBackOn(STUDIO, CARD))).toBe(true)
    expect(rpc).not.toHaveBeenCalled()
  })

  it('refuses a made-up card id or Space before any database call', async () => {
    expect(refused(await switchCardBackOn(STUDIO, "x'; drop table member_cards; --"))).toBe(true)
    expect(refused(await switchCardBackOn(STUDIO, undefined as never))).toBe(true)
    expect(refused(await switchCardBackOn('', CARD))).toBe(true)
    expect(refused(await switchCardBackOn('no-such-space', CARD))).toBe(true)
    expect(rpc).not.toHaveBeenCalled()
  })
})

describe('what the staffer is told', () => {
  it('pressing twice sends the same call twice; the database answers ok both times', async () => {
    expect(await switchCardBackOn(STUDIO, CARD)).toEqual({ data: undefined })
    expect(await switchCardBackOn(STUDIO, CARD)).toEqual({ data: undefined })
    expect(rpc.mock.calls.map(([, args]) => args)).toEqual(Array(2).fill({ p_card: CARD, p_space: STUDIO, p_actor: 'studio-staff' }))
  })

  it.each([
    ['revoked', 'was revoked'],
    ['replaced', 'new card took'],
    ['not_found', 'not one of this Space’s cards'],
    ['cap', `${SCANNER_LIMITS.cardsPerMember} live cards`],
    ['something_new', 'Could not switch that card back on'],
  ])('a refusal from the database (%s) says why and refreshes nothing', async (code, words) => {
    rpc.mockResolvedValueOnce({ data: code, error: null })
    const out = await switchCardBackOn(STUDIO, CARD)
    expect((out as { error: string }).error).toContain(words)
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it('reads the cap trigger’s own refusal as the cap, and any other error as a plain failure to retry', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { code: '23514', message: 'member_card_cap' } })
    expect(((await switchCardBackOn(STUDIO, CARD)) as { error: string }).error).toContain('live cards')
    rpc.mockResolvedValueOnce({ data: null, error: { code: '42883', message: 'function does not exist' } })   // the migration is not applied
    expect(((await switchCardBackOn(STUDIO, CARD)) as { error: string }).error).toContain('Could not switch that card back on')
    rpc.mockRejectedValueOnce(new Error('connection lost'))
    expect(((await switchCardBackOn(STUDIO, CARD)) as { error: string }).error).toContain('Could not switch that card back on')
  })
})
