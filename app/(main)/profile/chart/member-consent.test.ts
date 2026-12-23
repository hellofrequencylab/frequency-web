import { beforeEach, describe, expect, it, vi } from 'vitest'
import { saveMyChartAction, removeMyBirthDetailsAction, type SaveMyChartInput } from './actions'

const env = vi.hoisted(() => ({
  enabled: true, member: 'me' as string | null, team: false, touched: true,
  upsert: vi.fn(), update: vi.fn(), eq: vi.fn(), cache: vi.fn(),
}))
vi.mock('@/lib/auth', () => ({ getMyProfileId: () => env.member }))
vi.mock('@/lib/team/profile', () => ({ isOnTeam: () => env.team }))
vi.mock('@/lib/resonance/chart-flag', () => ({ chartResonanceMembersOn: () => env.enabled }))
vi.mock('next/cache', () => ({ revalidatePath: env.cache }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: () => ({
    from: (name: string) => {
      expect(name).toBe('member_match_prefs')
      return {
        upsert: env.upsert,
        update: env.update,
        eq: env.eq,
        select() { return this },
        maybeSingle() { return { data: env.touched ? { profile_id: env.member } : null, error: null } },
      }
    },
  }),
}))

const input: SaveMyChartInput = {
  birthDate: '1985-06-15', birthTime: '', birthPlace: null, timeConfidence: 'exact',
  useChart: true, chartPublic: false, resonance: false,
}
describe('private chart writes', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    Object.assign(env, { enabled: true, member: 'me', touched: true, team: false })
    env.upsert.mockResolvedValue({ error: null })
    env.update.mockReturnThis()
    env.eq.mockReturnThis()
  })

  it('fails closed for no session and a closed chart feature', async () => {
    for (const role of [{ member: null, enabled: true }, { member: 'me', enabled: false }]) {
      Object.assign(env, role)
      expect(await saveMyChartAction(input)).toHaveProperty('error')
      expect(await removeMyBirthDetailsAction()).toHaveProperty('error')
    }
    expect(env.update).not.toHaveBeenCalled()
    expect(env.upsert).not.toHaveBeenCalled()
  })

  it('defaults to private, including when already on the Team', async () => {
    env.team = true
    expect(await saveMyChartAction(input)).toHaveProperty('data')
    expect(env.upsert.mock.calls[0][0]).toMatchObject({
      profile_id: 'me', birth_data: { teamSharing: 'private' },
      astrology_opt_in: true, chart_public: false, chart_resonance_opt_in: false,
    })
  })

  it('requires an active Team role to share and allows withdrawal while keeping a private chart', async () => {
    const shared = { ...input, teamSharing: true }
    expect(await saveMyChartAction(shared)).toHaveProperty('error')
    expect(env.upsert).not.toHaveBeenCalled()
    env.team = true
    expect(await saveMyChartAction(shared)).toHaveProperty('data')
    expect(env.upsert.mock.calls[0][0].birth_data.teamSharing).toBe('shared')
    expect(await saveMyChartAction({ ...shared, teamSharing: false })).toHaveProperty('data')
    expect(env.upsert.mock.calls[1][0]).toMatchObject({ birth_data: { teamSharing: 'private' }, astrology_opt_in: true })
    expect(env.cache).toHaveBeenCalledWith('/team/people/me')
  })

  it('turns off every dependent switch on personal opt-out', async () => {
    await saveMyChartAction({ ...input, teamSharing: true, chartPublic: true, resonance: true, useChart: false })
    expect(env.upsert.mock.calls[0][0]).toMatchObject({
      birth_data: { teamSharing: 'private' }, astrology_opt_in: false, chart_public: false, chart_resonance_opt_in: false,
    })
  })

  it('erases the caller’s inputs, both artifacts and all switches atomically', async () => {
    expect(await removeMyBirthDetailsAction()).toHaveProperty('data')
    expect(env.update).toHaveBeenCalledTimes(1)
    expect(env.eq).toHaveBeenCalledWith('profile_id', 'me')
    expect(env.update.mock.calls[0][0]).toMatchObject({
      birth_data: null, natal_chart: null, birth_sky: null,
      astrology_opt_in: false, chart_public: false, chart_resonance_opt_in: false,
    })
    for (const path of ['/profile/chart', '/apps/onesky', '/team', '/team/people/me', '/admin/team/person/me']) {
      expect(env.cache).toHaveBeenCalledWith(path)
    }
  })

  it('never reports a silent zero-row deletion as a success', async () => {
    env.touched = false
    expect(await removeMyBirthDetailsAction()).toHaveProperty('error')
    expect(env.cache).not.toHaveBeenCalled()
  })
})
