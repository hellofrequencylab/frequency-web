import { beforeEach, describe, expect, it, vi } from 'vitest'

// The loader against fakes for its sources: the settings row, the two spend tables, the AI usage ledger,
// the email log, Google's ad cost and Money. Shaped like production on 2026-12-14, where the two spend
// tables do not exist yet.

type Row = Record<string, unknown>
const MISSING = { message: "Could not find the table 'public.ops_budget_months' in the schema cache", code: 'PGRST205' }
const db: {
  settings: Row | null
  settingsError: boolean
  writeError: boolean
  upserts: Row[]
  tables: Record<string, Row[] | { message: string; code?: string }>
  sent: number | null
  writes: { table: string; op: string; payload?: unknown; filters: [string, unknown][] }[]
} = { settings: null, settingsError: false, writeError: false, upserts: [], tables: {}, sent: 1519, writes: [] }
const ads: { rows: { date: string; cost: number }[] | Error } = { rows: [] }
const money: { value: Row } = { value: {} }

function query(table: string) {
  const state: { op: string; payload?: unknown; filters: [string, unknown][]; head: boolean; range: [number, number] | null } = { op: 'select', filters: [], head: false, range: null }
  const answer = () => {
    const source = db.tables[table]
    if (source === undefined || !Array.isArray(source)) return { data: null, error: source ?? { message: 'unreadable' }, count: null }
    if (table === 'email_events') return db.sent === null ? { data: null, error: { message: 'down' }, count: null } : { data: null, error: null, count: db.sent }
    if (state.op !== 'select') {
      db.writes.push({ table, op: state.op, payload: state.payload, filters: state.filters })
      if (state.op === 'insert') return { data: [{ id: 'new-entry' }], error: null }
      const id = state.filters.find(([k]) => k === 'id')?.[1]
      return { data: id ? source.filter((r) => r.id === id) : [{}], error: null }
    }
    let out = source
    for (const [k, v] of state.filters) if (k === 'id') out = out.filter((r) => (Array.isArray(v) ? v.includes(r.id) : r.id === v))
    return { data: state.range ? out.slice(state.range[0], state.range[1] + 1) : out, error: null }
  }
  const chain: Record<string, unknown> = {}
  for (const m of ['order', 'limit', 'gte', 'lt']) chain[m] = () => chain
  chain.select = (_c: string, opts?: { head?: boolean }) => ((state.head = !!opts?.head), chain)
  for (const m of ['eq', 'in']) chain[m] = (k: string, v: unknown) => (state.filters.push([k, v]), chain)
  chain.range = (a: number, b: number) => ((state.range = [a, b]), chain)
  for (const op of ['insert', 'update', 'upsert', 'delete']) chain[op] = (payload?: unknown) => ((state.op = op), (state.payload = payload), chain)
  chain.then = (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => Promise.resolve(answer()).then(resolve, reject)
  return chain
}

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      if (table !== 'platform_settings') return query(table)
      return {
        select: () => ({ eq: (_c: string, key: string) => ({ maybeSingle: async () => (db.settingsError ? { data: null, error: { message: 'down' } } : { data: key === 'ops_budget' ? db.settings : null, error: null }) }) }),
        upsert: async (row: Row) => {
          if (db.writeError) return { error: { message: 'down' } }
          db.upserts.push(row)
          db.settings = { value: row.value }
          return { error: null }
        },
      }
    },
  }),
}))
vi.mock('@/lib/site-watch/google', () => ({
  readAdCostByDay: async () => {
    if (ads.rows instanceof Error) throw ads.rows
    return ads.rows
  },
}))
vi.mock('./money', () => ({ loadMoneySummary: async () => money.value }))

import { deleteSpendEntry, loadBudget, loadBudgetSummary, readBudgetSettings, saveBudgetSettings, saveMonthAmounts, saveSpendEntry } from './budget'

const NOW = new Date('2026-12-14T20:00:00Z')
const ENTRY = '11111111-1111-4111-8111-111111111111'

function production() {
  db.settings = null
  db.settingsError = false
  db.writeError = false
  db.upserts = []
  db.writes = []
  db.sent = 1519
  db.tables = {
    ai_usage: [
      { created_at: '2026-11-20T18:00:00Z', cost_usd: 0.4542 },
      { created_at: '2026-12-03T18:00:00Z', cost_usd: 2.1 },
      { created_at: '2026-12-14T19:00:00Z', cost_usd: 2.2155 },
    ],
    email_events: [],
    profiles: [{ id: 'p1', display_name: 'Daniel', handle: 'daniel' }],
    ops_budget_months: MISSING,
    ops_budget_entries: MISSING,
  }
  ads.rows = new Error('no reporting credential and no keyless provider')
  money.value = { available: true, partial: false, netThisMonthCents: 44_100 }
}
function switchedOn() {
  db.tables.ops_budget_months = [{ month: '2026-12', category: 'hosting', amount_cents: 2_000, note: 'Pro plan', entered_by: 'p1', entered_at: '2026-12-02T18:00:00Z' }]
  db.tables.ops_budget_entries = [{ id: ENTRY, spent_on: '2026-12-05', category: 'tools', vendor: 'Namecheap', amount_cents: 60_000, note: null, created_by: 'p1', created_at: '2026-12-05T18:00:00Z', updated_by: null, updated_at: null }]
}

beforeEach(production)

describe('loadBudgetSummary', () => {
  it('returns the card shape for production today: AI live, the rest empty, nothing as zero', async () => {
    expect(await loadBudgetSummary(NOW)).toEqual({
      month: '2026-12',
      spentCents: 432,
      limitCents: null,
      leftCents: null,
      overCategories: [],
      staleCategories: ['Hosting', 'Database', 'Email', 'Payment fees', 'Domains and tools', 'Other'],
      available: true,
      href: '/admin/budget',
    })
  })

  it('names what is over and what is left once limits and spend are in', async () => {
    switchedOn()
    db.settings = { value: JSON.stringify({ limits: { ai: 400, hosting: 5_000, tools: 100_000 }, agreedLimitCents: 50_000 }) }
    expect(await loadBudgetSummary(NOW)).toMatchObject({ spentCents: 432 + 2_000 + 60_000, limitCents: 105_400, leftCents: 42_968, overCategories: ['AI'], staleCategories: ['Database', 'Email', 'Payment fees', 'Other'] })
  })

  it('says not available, with no numbers, when nothing answers', async () => {
    db.settingsError = true
    db.tables = {}
    expect(await loadBudgetSummary(NOW)).toEqual({ month: '2026-12', spentCents: null, limitCents: null, leftCents: null, overCategories: [], staleCategories: [], available: false, href: '/admin/budget' })
  })
})

describe('loadBudget', () => {
  it('renders before the migration is applied: storage off, live categories and limits still shown', async () => {
    const view = await loadBudget(null, NOW)
    expect(view.storage).toBe('off')
    expect(view.lines.find((l) => l.key === 'ai')).toMatchObject({ mode: 'live', spentCents: 432 })
    expect(view.lines.find((l) => l.key === 'ads')).toMatchObject({ mode: 'unavailable', spentCents: null })
    expect(view.lines.find((l) => l.key === 'hosting')).toMatchObject({ mode: 'not_entered', spentCents: null })
    expect(view.settings).toEqual({ limits: {}, agreedLimitCents: null })
    expect(view.missing).toEqual(['Google Ads cost'])
    expect(view.emailsSent).toBe(1519)
    expect(view).toMatchObject({ netRevenueCents: 44_100, netAfterSpendCents: 44_100 - 432, available: true })
    expect(view.projection).toEqual({ cents: 992, from: ['AI'] })
  })

  it('reads Google ad cost when it answers, and treats no rows at all as no answer', async () => {
    ads.rows = [{ date: '20261201', cost: 10 }, { date: '20261213', cost: 17 }]
    expect((await loadBudget(null, NOW)).lines.find((l) => l.key === 'ads')).toMatchObject({ mode: 'live', spentCents: 2_700 })
    ads.rows = []
    const none = await loadBudget(null, NOW)
    expect(none.lines.find((l) => l.key === 'ads')).toMatchObject({ mode: 'unavailable', spentCents: null })
    expect(none.missing).toContain('Google Ads cost')
  })

  it('pages the AI ledger past the 1,000 row cap', async () => {
    db.tables.ai_usage = Array.from({ length: 2_300 }, () => ({ created_at: '2026-12-03T18:00:00Z', cost_usd: 0.01 }))
    expect((await loadBudget(null, NOW)).lines.find((l) => l.key === 'ai')?.spentCents).toBe(2_300)
  })

  it('makes AI not available, never a short sum, when the ledger cannot be read', async () => {
    db.tables.ai_usage = { message: 'down' }
    const view = await loadBudget(null, NOW)
    expect(view.lines.find((l) => l.key === 'ai')).toMatchObject({ mode: 'unavailable', spentCents: null })
    expect(view.missing).toContain('AI usage')
    expect(view.netAfterSpendCents).toBeNull()
  })

  it('shows entered spend with who entered it, and keeps Money out of a past month', async () => {
    switchedOn()
    const view = await loadBudget(null, NOW)
    expect(view.storage).toBe('on')
    expect(view.lines.find((l) => l.key === 'hosting')).toMatchObject({ mode: 'by_hand', spentCents: 2_000, enteredBy: 'p1', note: 'Pro plan' })
    expect(view.entries).toHaveLength(1)
    expect(view.names).toEqual({ p1: 'Daniel' })
    const past = await loadBudget('2026-11', NOW)
    expect(past).toMatchObject({ month: '2026-11', isCurrent: false, netRevenueCents: null, netAfterSpendCents: null, projection: null })
    expect(past.lines.find((l) => l.key === 'ai')?.spentCents).toBe(45)
  })

  it('tells an unreadable table from a missing one', async () => {
    db.tables.ops_budget_months = { message: 'timeout' }
    const view = await loadBudget(null, NOW)
    expect(view.storage).toBe('error')
    expect(view.lines.find((l) => l.key === 'hosting')?.mode).toBe('unavailable')
    expect(view.missing).toContain('What was entered by hand')
  })

  it('leaves net after spend empty when Money is not available', async () => {
    money.value = { available: false, partial: true, netThisMonthCents: 0 }
    const view = await loadBudget(null, NOW)
    expect(view.netRevenueCents).toBeNull()
    expect(view.netAfterSpendCents).toBeNull()
    expect(view.missing).toContain('Money')
  })
})

describe('the writes', () => {
  it('save the limits and return before and after, and never write over settings they could not read', async () => {
    const next = { limits: { ai: 5_000 }, agreedLimitCents: 50_000 }
    expect(await saveBudgetSettings(next, 'p1')).toEqual({ before: { limits: {}, agreedLimitCents: null }, after: next })
    expect(db.upserts[0]).toMatchObject({ key: 'ops_budget', updated_by: 'p1' })
    expect(await readBudgetSettings()).toEqual(next)
    db.settingsError = true
    await expect(saveBudgetSettings(next, 'p1')).rejects.toThrow()
    expect(db.upserts).toHaveLength(1)
    db.settingsError = false
    db.writeError = true
    await expect(saveBudgetSettings(next, 'p1')).rejects.toThrow('could not be saved')
  })

  it('say off, and write nothing, while the tables are not there', async () => {
    expect(await saveMonthAmounts({ month: '2026-12', amounts: [{ category: 'hosting', cents: 2_000, note: '' }] }, 'p1', NOW)).toEqual({ ok: false, reason: 'off' })
    expect(await saveSpendEntry({ id: null, spentOn: '2026-12-05', category: 'tools', vendor: 'Namecheap', cents: 1_800, note: '' }, 'p1', NOW)).toEqual({ ok: false, reason: 'off' })
    expect(await deleteSpendEntry(ENTRY)).toEqual({ ok: false, reason: 'off' })
    expect(db.writes).toHaveLength(0)
  })

  it('set and clear a month by category, and refuse a month outside the six on the page', async () => {
    switchedOn()
    const result = await saveMonthAmounts({ month: '2026-12', amounts: [{ category: 'hosting', cents: 2_500, note: 'Pro' }, { category: 'other', cents: 0, note: '' }, { category: 'email', cents: null, note: '' }] }, 'p1', NOW)
    expect(result).toMatchObject({ ok: true, changed: { month: '2026-12', cleared: ['email'] } })
    expect(db.writes.map((w) => w.op)).toEqual(['upsert', 'delete'])
    expect(db.writes[0].payload).toMatchObject([{ month: '2026-12', category: 'hosting', amount_cents: 2_500, note: 'Pro', entered_by: 'p1' }, { category: 'other', amount_cents: 0, note: null }])
    expect(db.writes[1].filters).toEqual([['month', '2026-12'], ['category', ['email']]])
    expect(await saveMonthAmounts({ month: '2025-01', amounts: [{ category: 'hosting', cents: 1, note: '' }] }, 'p1', NOW)).toEqual({ ok: false, reason: 'failed' })
    expect(db.writes).toHaveLength(2)
  })

  it('add, change and delete a one-off entry, and say gone for one that is not there', async () => {
    switchedOn()
    const fresh = { id: null, spentOn: '2026-12-05', category: 'tools' as const, vendor: 'Namecheap', cents: 1_800, note: '' }
    expect(await saveSpendEntry(fresh, 'p1', NOW)).toMatchObject({ ok: true, changed: { id: 'new-entry', before: null } })
    expect(db.writes[0]).toMatchObject({ op: 'insert', payload: [{ vendor: 'Namecheap', amount_cents: 1_800, created_by: 'p1' }] })
    expect(await saveSpendEntry({ ...fresh, id: ENTRY, cents: 2_000 }, 'p2', NOW)).toMatchObject({ ok: true, changed: { id: ENTRY, before: { amount_cents: 60_000 }, after: { amount_cents: 2_000 } } })
    expect(db.writes[1]).toMatchObject({ op: 'update', payload: { amount_cents: 2_000, updated_by: 'p2' } })
    expect(await saveSpendEntry({ ...fresh, id: '22222222-2222-4222-8222-222222222222' }, 'p1', NOW)).toEqual({ ok: false, reason: 'gone' })
    expect(await deleteSpendEntry(ENTRY)).toMatchObject({ ok: true, changed: { id: ENTRY, before: { vendor: 'Namecheap' } } })
    expect(await deleteSpendEntry('22222222-2222-4222-8222-222222222222')).toEqual({ ok: false, reason: 'gone' })
  })
})
