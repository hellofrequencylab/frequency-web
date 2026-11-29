import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// SEASON AUTO-GO-LIVE + ROLLOVER on a frozen clock. The cron promotes the EARLIEST scheduled season
// whose starts_at has arrived, one per run, re-asserting status='scheduled' on the flip. When the
// Live season's ends_at has passed and the due season is the next number, it closes the Live one
// through reset_season first; any other Live season blocks. Every run lines the Quests up with the
// Live season, and an archived Quest's official Journeys keep a 7-day grace to finish.

const NOW = new Date('2026-12-21T08:10:00.000Z')
type Row = Record<string, unknown>
const tables: Record<string, Row[]> = { seasons: [], quests: [], journey_plans: [] }
let updateError: string | null = null
const rpcCalls: string[] = []
const seasonUpdates: { id: unknown; status: unknown }[] = []

function from(table: string) {
  let mode: 'select' | 'update' = 'select'
  let patch: Row = {}
  const preds: ((r: Row) => boolean)[] = []
  const eqs: [string, unknown][] = []
  const rows = () => tables[table].filter((r) => preds.every((p) => p(r)))
  const api: Record<string, unknown> = {
    select: () => api,
    update: (p: Row) => ((mode = 'update'), (patch = p), api),
    eq: (c: string, v: unknown) => (eqs.push([c, v]), preds.push((r) => r[c] === v), api),
    neq: (c: string, v: unknown) => (preds.push((r) => r[c] !== v), api),
    not: (c: string, _op: string, _v: null) => (preds.push((r) => r[c] != null), api),
    in: (c: string, vs: unknown[]) => (preds.push((r) => vs.includes(r[c])), api),
    lte: (c: string, v: string) => (preds.push((r) => String(r[c]) <= v), api),
    order: () => api,
    maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
    then: (res: (v: unknown) => unknown) => {
      if (mode === 'update') {
        if (table === 'seasons') seasonUpdates.push({ id: eqs.find(([c]) => c === 'id')?.[1], status: eqs.find(([c]) => c === 'status')?.[1] })
        const hit = rows()
        if (!updateError) hit.forEach((r) => Object.assign(r, patch))
        return Promise.resolve({ data: hit, error: updateError ? { message: updateError } : null }).then(res)
      }
      const data = rows().sort((a, b) => String(a.starts_at ?? '').localeCompare(String(b.starts_at ?? '')))
      return Promise.resolve({ data, error: null }).then(res)
    },
  }
  return api
}

// reset_season(): end the Live season; the next-number insert conflicts with the scheduled row.
async function rpc(name: string) {
  rpcCalls.push(name)
  tables.seasons.filter((s) => s.status === 'active').forEach((s) => (s.status = 'ended'))
  return { error: null }
}
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from, rpc }) }))

import { promoteDueScheduledSeasons, QUEST_ROLLOVER_GRACE_DAYS } from './seasons'

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  seasonUpdates.length = 0
  rpcCalls.length = 0
  updateError = null
  tables.quests = []
  tables.journey_plans = []
})
afterEach(() => vi.useRealTimers())

const s = (id: string, n: number, starts_at: string, status = 'scheduled', ends_at: string | null = null): Row => ({
  id, season_number: n, name: id, starts_at, ends_at, status,
})

describe('promoteDueScheduledSeasons', () => {
  it('does nothing before the go-live time', async () => {
    tables.seasons = [s('a', 2, '2026-12-21T08:11:00.000Z')]
    const r = await promoteDueScheduledSeasons()
    expect(r).toMatchObject({ scheduledDue: 0, promoted: 0, promotedId: null, skippedBecauseActive: false, closedId: null })
    expect(tables.seasons[0].status).toBe('scheduled')
  })

  it('promotes the earliest due season, and only one per run', async () => {
    tables.seasons = [s('late', 3, '2026-11-30T00:00:00.000Z'), s('early', 2, '2026-11-01T00:00:00.000Z')]
    const r = await promoteDueScheduledSeasons()
    expect(r).toMatchObject({ scheduledDue: 2, promoted: 1, promotedId: 'early' })
    expect(tables.seasons.map((x) => [x.id, x.status])).toEqual([['late', 'scheduled'], ['early', 'active']])
    expect(seasonUpdates).toEqual([{ id: 'early', status: 'scheduled' }])
  })

  it('goes live exactly at starts_at', async () => {
    tables.seasons = [s('now', 2, NOW.toISOString())]
    expect((await promoteDueScheduledSeasons()).promoted).toBe(1)
  })

  it('closes a Live season whose end has passed, then opens the next one (the solstice rollover)', async () => {
    tables.seasons = [
      s('s1', 1, '2026-06-21T00:00:00.000Z', 'active', '2026-09-22T00:00:00.000Z'),
      s('s2', 2, '2026-12-21T08:00:00.000Z'),
    ]
    const r = await promoteDueScheduledSeasons()
    expect(rpcCalls).toEqual(['reset_season'])
    expect(r).toMatchObject({ closedId: 's1', promoted: 1, promotedId: 's2', skippedBecauseActive: false })
    expect(tables.seasons.map((x) => [x.id, x.status])).toEqual([['s1', 'ended'], ['s2', 'active']])
  })

  it('never closes a Live season that has not ended yet', async () => {
    tables.seasons = [
      s('live', 1, '2026-09-01T00:00:00.000Z', 'active', '2027-01-01T00:00:00.000Z'),
      s('due', 2, '2026-11-01T00:00:00.000Z'),
    ]
    const r = await promoteDueScheduledSeasons()
    expect(rpcCalls).toEqual([])
    expect(r).toMatchObject({ scheduledDue: 1, promoted: 0, skippedBecauseActive: true })
    expect(seasonUpdates).toHaveLength(0)
  })

  it('never closes a Live season with no end date, or when the due season skips a number', async () => {
    tables.seasons = [s('live', 1, '2026-09-01T00:00:00.000Z', 'active'), s('due', 2, '2026-11-01T00:00:00.000Z')]
    expect((await promoteDueScheduledSeasons()).skippedBecauseActive).toBe(true)
    tables.seasons = [s('live', 1, '2026-06-01T00:00:00.000Z', 'active', '2026-09-01T00:00:00.000Z'), s('due', 3, '2026-11-01T00:00:00.000Z')]
    expect((await promoteDueScheduledSeasons()).skippedBecauseActive).toBe(true)
    expect(rpcCalls).toEqual([])
  })

  it('opens the new Quest, archives the old one, and gives its Journeys a 7-day grace', async () => {
    tables.seasons = [
      s('s1', 1, '2026-06-21T00:00:00.000Z', 'active', '2026-09-22T00:00:00.000Z'),
      s('s2', 2, '2026-12-21T08:00:00.000Z'),
    ]
    tables.quests = [
      { id: 'q1', season: 1, status: 'active' },
      { id: 'q2', season: 2, status: 'scheduled' },
      { id: 'evergreen', season: null, status: 'active' },
    ]
    tables.journey_plans = [
      { id: 'j-open', quest_id: 'q1', official: true, window_ends_at: null },
      { id: 'j-early', quest_id: 'q1', official: true, window_ends_at: '2026-09-13T23:59:59.000Z' },
      { id: 'j-unofficial', quest_id: 'q1', official: false, window_ends_at: null },
      { id: 'j-new', quest_id: 'q2', official: true, window_ends_at: '2027-01-18T08:00:00.000Z' },
    ]
    const r = await promoteDueScheduledSeasons()
    expect(r).toMatchObject({ questsArchived: 1, questsOpened: 1 })
    expect(tables.quests.map((q) => [q.id, q.status])).toEqual([['q1', 'archived'], ['q2', 'active'], ['evergreen', 'active']])
    const grace = new Date(Date.parse('2026-12-21T08:00:00.000Z') + QUEST_ROLLOVER_GRACE_DAYS * 86_400_000).toISOString()
    const ends = Object.fromEntries(tables.journey_plans.map((p) => [p.id, p.window_ends_at]))
    expect(ends).toEqual({ 'j-open': grace, 'j-early': '2026-09-13T23:59:59.000Z', 'j-unofficial': null, 'j-new': '2027-01-18T08:00:00.000Z' })

    // A second tick changes nothing.
    const again = await promoteDueScheduledSeasons()
    expect(again).toMatchObject({ promoted: 0, questsArchived: 0, questsOpened: 0, closedId: null })
  })

  it('throws on a write error so the cron reports failure', async () => {
    tables.seasons = [s('due', 2, '2026-11-01T00:00:00.000Z')]
    updateError = 'boom'
    await expect(promoteDueScheduledSeasons()).rejects.toThrow('boom')
  })
})
