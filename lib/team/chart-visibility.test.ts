import { beforeEach, describe, expect, it, vi } from 'vitest'
import { isTeamChartVisible } from './chart-visibility'
import { readTeamBirth, writeTeamBirth } from './team'

const env = vi.hoisted(() => ({
  row: null as Record<string, unknown> | null,
  upsert: vi.fn(), update: vi.fn(), insert: vi.fn(), eq: vi.fn(), result: vi.fn(),
}))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (name: string) => {
      expect(name).toBe('member_match_prefs')
      return {
        upsert: env.upsert, update: env.update, insert: env.insert, eq: env.eq,
        select() { return this },
        limit: () => ({ data: env.row ? [env.row] : [], error: null }),
        maybeSingle: env.result,
      }
    },
  }),
}))
vi.mock('@/lib/resonance/chart-flag', () => ({ chartResonanceMembersOn: () => true }))

const birth = { date: '1985-06-15', time: '10:30', timeConfidence: 'about' }
const record = { birth_data: birth, natal_chart: { v: 1 }, birth_sky: { v: 2 } }

describe('Team chart visibility', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    env.row = { birth_data: { ...birth, teamSharing: 'private' }, astrology_opt_in: true, updated_at: 'first' }
    env.result.mockImplementation(() => ({ data: env.row, error: null }))
    env.upsert.mockResolvedValue({ error: null })
    env.eq.mockReturnThis()
    env.insert.mockReturnThis()
    env.update.mockReturnThis()
  })

  it('respects an existing Team opt-in and hides disabled, empty or unrecognized records', () => {
    expect(isTeamChartVisible(true, birth)).toBe(true)
    expect(isTeamChartVisible(true, { ...birth, teamSharing: 'shared' })).toBe(true)
    expect(isTeamChartVisible(true, { ...birth, teamSharing: null })).toBe(false)
    expect(isTeamChartVisible(true, null)).toBe(false)
    expect(isTeamChartVisible(false, { ...birth, teamSharing: 'shared' })).toBe(false)
  })

  it('keeps private details editable by their owner and out of an admin form', async () => {
    expect(await readTeamBirth('me', 'me')).toMatchObject({ date: birth.date, optIn: false, about: true })
    expect(await readTeamBirth('me', 'other')).toEqual({
      restricted: true, optIn: false, date: '', time: '', place: null,
    })
    expect(await writeTeamBirth('me', true, record, 'other')).toBe(false)
    expect(await writeTeamBirth('me', false, null, 'other')).toBe(false)
    expect(env.upsert).not.toHaveBeenCalled()
    expect(env.update).not.toHaveBeenCalled()
    expect(env.insert).not.toHaveBeenCalled()
  })

  it('supports withdrawing Team access without deleting or publishing the chart', async () => {
    env.row = { ...env.row, birth_data: { ...birth, teamSharing: 'shared' } }
    expect(await readTeamBirth('me', 'other')).toMatchObject({ date: birth.date, optIn: true })
    expect(await writeTeamBirth('me', false, record, 'me')).toBe(true)
    const saved = env.upsert.mock.calls[0][0]
    expect(saved).toMatchObject({
      profile_id: 'me', astrology_opt_in: true,
      ...record, birth_data: { ...birth, teamSharing: 'private' },
    })
    expect(saved).not.toHaveProperty('chart_public')
    expect(saved).not.toHaveProperty('chart_resonance_opt_in')
  })

  it('prevents an admin write that races a withdrawal', async () => {
    env.row = { ...env.row, birth_data: { ...birth, teamSharing: 'shared' } }
    env.result.mockResolvedValueOnce({ data: env.row, error: null }).mockResolvedValueOnce({ data: null, error: null })
    expect(await writeTeamBirth('me', true, record, 'admin')).toBe(false)
    expect(env.eq).toHaveBeenCalledWith('updated_at', 'first')
    expect(env.upsert).not.toHaveBeenCalled()
  })

  it('clears personal and public switches on removal through Team', async () => {
    expect(await writeTeamBirth('me', false, null, 'me')).toBe(true)
    expect(env.upsert.mock.calls[0][0]).toMatchObject({
      profile_id: 'me', birth_data: null, birth_sky: null, natal_chart: null,
      chart_public: false, chart_resonance_opt_in: false, astrology_opt_in: false,
    })
  })
})
