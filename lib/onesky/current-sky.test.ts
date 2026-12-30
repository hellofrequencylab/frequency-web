import { describe, it, expect, vi } from 'vitest'
import { buildBirthRecord } from '@/lib/astrology/birth-input'
import { parseBirthSky } from '@/lib/astrology/sky-data'
import { profileChartChip, type MatchPrefs } from '@/lib/match/prefs'
import { currentSky } from './current-sky'
import { memberChart } from './member-chart'

const prefsRow = vi.hoisted(() => vi.fn())
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: prefsRow }) }) }) }),
}))

const date = '1985-06-15'
const place = { label: 'New York', lat: 40.7128, lng: -74.006 }
function saved(time: string) {
  const result = buildBirthRecord({ date, time, place: time ? place : null })
  if ('error' in result) throw Error(result.error)
  return { birth: result.record.birth_data, sky: parseBirthSky(result.record.birth_sky)! }
}
describe('chart corrections', () => {
  it('drops a cached timed reading and its public chip when the time is removed or changed', () => {
    const { birth, sky } = saved('10:30')
    const prefs: MatchPrefs = {
      connectIntent: [], romanceMode: false, natalChart: null, birthSky: sky, birthData: birth,
      astrologyOptIn: true, chartResonanceOptIn: false, chartPublic: true, housingChartOptIn: false,
    }
    expect(memberChart(prefs, false).sky?.angles).toBeDefined()
    for (const change of [{ time: null }, { time: '11:30' }, { date: '1985-06-14' }, { tz: 'invalid' }, { place: null }]) {
      const result = memberChart({ ...prefs, birthData: { ...birth, ...change } }, false)
      expect(result.sky).toBeNull()
      expect(result.chip).toBeNull()
      expect(result.reading?.rising).toBeFalsy()
      expect(result.reading?.hd).toBeFalsy()
    }
  })
  it('withholds the public profile chip after a time correction even with sharing enabled', async () => {
    const { birth, sky } = saved('10:30')
    const data = { profile_id: 'owner', birth_data: birth, birth_sky: sky, astrology_opt_in: true, chart_public: true }
    prefsRow.mockResolvedValueOnce({ data })
    expect(await profileChartChip('owner')).toContain('Gemini')
    prefsRow.mockResolvedValueOnce({ data: { ...data, birth_data: { ...birth, time: null } } })
    expect(await profileChartChip('owner')).toBeNull()
  })
  it('keeps a fresh date-only reading and discards time-specific fields and stale dates', () => {
    const { birth, sky } = saved('')
    const exact = saved('10:30').sky
    const result = currentSky(birth, { ...sky, angles: exact.angles, design: exact.design })
    expect(result?.personality).toEqual(sky.personality)
    expect(result).not.toHaveProperty('design')
    expect(result).not.toHaveProperty('angles')
    expect(currentSky({ ...birth, date: '1985-06-14' }, sky)).toBeNull()
  })
})
