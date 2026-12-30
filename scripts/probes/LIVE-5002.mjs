// Synthetic positions. Exercise both real readers, including the public preference lookup.
import assert from 'node:assert/strict'
import { loadProbeModule as load } from '../lib/probe-module.mjs'

const skyData = load('lib/astrology/sky-data.ts')
const chartData = load('lib/astrology/chart-data.ts')
const design = load('lib/astrology/human-design.ts', { './sky-data': skyData })
const chips = load('lib/astrology/chart-chip.ts', {
  './chart-data': chartData, './sky-data': skyData, './human-design': design,
  './signs': load('lib/astrology/signs.ts'),
})
const common = {
  '@/lib/onesky/current-sky': load('lib/onesky/current-sky.ts'),
  '@/lib/astrology/chart-chip': chips,
}
const { memberChart } = load('lib/onesky/member-chart.ts', {
  ...common,
  '@/lib/team/chart-visibility': load('lib/team/chart-visibility.ts'),
  './reading': load('lib/onesky/reading.ts', {
    ...common,
    '@/lib/astrology/sky-data': skyData,
    '@/lib/astrology/human-design': design,
    '@/lib/astrology/chinese-zodiac': load('lib/astrology/chinese-zodiac.ts'),
    '@/lib/team/chart-art': load('lib/team/chart-art.ts', { '@/lib/astrology/human-design': design }),
  }),
})

const birth = { date: '1996-02-29', time: '23:58', tz: 'America/New_York', place: { lat: 40.7, lng: -74 } }
const personality = Object.fromEntries(skyData.SKY_BODIES.map((body, i) => [body, 12 + i * 27]))
const sky = {
  v: 2, precision: 'timed', instantMs: Date.parse('1996-03-01T04:58Z'),
  personality, design: { ...personality, sun: 284 }, angles: { asc: 192, mc: 102 },
}
const row = { birth_data: birth, birth_sky: sky, astrology_opt_in: true, chart_public: true }
const query = {
  select: () => query,
  eq: (key, id) => ({ maybeSingle: async () => ({ data: key === 'profile_id' && id === 'member' ? row : null }) }),
}
const { profileChartChip, getMyMatchPrefs } = load('lib/match/prefs.ts', {
  ...common,
  '@/lib/astrology/sky-data': skyData,
  '@/lib/astrology/chart-data': chartData,
  '@/lib/supabase/admin': { createAdminClient: () => ({ from: table => table === 'member_match_prefs' && query }) },
})
async function read(change) {
  row.birth_data = { ...birth, ...change }
  const view = memberChart(await getMyMatchPrefs('member'), false)
  assert.equal(await profileChartChip('member'), view.chip)
  return view
}
const valid = await read({})
assert.ok(valid.reading?.hd && valid.reading.rising)
assert.match(valid.chip, /Rising/)
for (const change of [
  { time: '23:59' }, { time: null }, { date: '1996-03-01' }, { tz: 'America/Chicago' },
  { tz: 'Invalid/Zone' }, { place: null }, { place: { lat: 40.7 } },
]) {
  const view = await read(change)
  assert.equal(view.sky, null)
  assert.equal(view.chip, null)
  assert.ok(!view.reading?.rising && !view.reading?.hd)
}
row.birth_sky = { ...sky, precision: 'date-only', instantMs: Date.parse(birth.date + 'T12:00Z') }
const day = await read({ time: null })
assert.deepEqual(day.sky, { v: 2, precision: 'date-only', instantMs: row.birth_sky.instantMs, personality })
assert.ok(day.chip && !day.chip.includes('Rising') && !day.reading?.hd)
assert.equal((await read({ date: '1996-02-28', time: null })).sky, null)
row.birth_sky = sky
row.chart_public = false
assert.equal((await read({})).chip, null)
row.astrology_opt_in = false
assert.equal((await read({})).reading, null)
