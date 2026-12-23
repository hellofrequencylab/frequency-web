import { beforeEach, describe, expect, it, vi } from 'vitest'
import { searchTeamBirthCityAction } from './birth-actions'

// MOCKED: identity, the Team tag, the admin guard, the limiter and the place lookup. This proves who
// may use the Team editor's city search, and that a refusal never reaches the lookup.
const s = vi.hoisted(() => ({ me: null as string | null, team: new Set<string>(), admins: new Set<string>(), limited: false, lookUp: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => s.me }))
vi.mock('@/lib/team/team', () => ({ isTeamTarget: async (id: string) => s.team.has(id), writeTeamBirth: vi.fn() }))
vi.mock('@/lib/admin/guard', () => ({
  requireAdmin: async () => {
    if (!s.me || !s.admins.has(s.me)) throw new Error('NEXT_REDIRECT')
    return { profileId: s.me, role: 'admin' }
  },
}))
vi.mock('@/lib/rate-limit', () => ({ rateLimitOk: async () => !s.limited }))
vi.mock('@/lib/onesky/birth-city-search', () => ({
  BIRTH_CITY_LIMIT: 20,
  birthCityQuery: (text: string) => (typeof text === 'string' && text.trim().length >= 2 ? text.trim() : null),
  lookUpBirthCity: (q: string) => s.lookUp(q),
}))

beforeEach(() => {
  s.me = null
  s.team = new Set(['teammate'])
  s.admins = new Set(['admin'])
  s.limited = false
  s.lookUp.mockReset().mockResolvedValue({ status: 'ok', places: [] })
})

describe('the Team editor birth city search', () => {
  it('refuses a signed-out caller and a member who is neither on the Team nor an admin', async () => {
    expect(await searchTeamBirthCityAction('Lisbon')).toEqual({ status: 'denied' })
    s.me = 'member'
    expect(await searchTeamBirthCityAction('Lisbon')).toEqual({ status: 'denied' })
    expect(s.lookUp).not.toHaveBeenCalled()
  })

  it('answers a teammate and an admin editing a teammate', async () => {
    for (const who of ['teammate', 'admin']) {
      s.me = who
      expect(await searchTeamBirthCityAction(' Lisbon ')).toEqual({ status: 'ok', places: [] })
    }
    expect(s.lookUp.mock.calls).toEqual([['Lisbon'], ['Lisbon']])
  })

  it('rejects text too short to search and stops at the per-person limit, without a lookup', async () => {
    s.me = 'teammate'
    expect(await searchTeamBirthCityAction('L')).toEqual({ status: 'invalid' })
    s.limited = true
    expect(await searchTeamBirthCityAction('Lisbon')).toEqual({ status: 'limited' })
    expect(s.lookUp).not.toHaveBeenCalled()
  })
})
