import { describe, expect, it } from 'vitest'
import {
  CATEGORIES,
  CATEGORY_KEYS,
  DEFAULT_BUDGET_SETTINGS,
  HISTORY_MONTHS,
  adCostByMonth,
  aiCostByMonth,
  budgetSettingsSchema,
  buildBudget,
  isMonthKey,
  monthAmountsSchema,
  monthClock,
  needsBoth,
  netAfterSpend,
  parseBudgetSettings,
  parseDollars,
  pickMonth,
  projectLive,
  settingsFromForm,
  spendEntrySchema,
  toMonthAmount,
  toSpendEntry,
  type BudgetInput,
  type MonthAmount,
  type SpendEntry,
} from './budget-core'

// Noon Pacific on 14 December 2026: day 14 of 31, 13.5 days gone.
const NOW = new Date('2026-12-14T20:00:00Z')

const amount = (category: MonthAmount['category'], cents: number, month = '2026-12'): MonthAmount => ({ month, category, cents, note: '', enteredBy: 'p1', enteredAt: '2026-12-02T18:00:00Z' })
const entry = (over: Partial<SpendEntry> = {}): SpendEntry => ({ id: 'e1', spentOn: '2026-12-05', category: 'tools', vendor: 'Namecheap', cents: 1_800, note: '', enteredBy: 'p1', enteredAt: '2026-12-05T18:00:00Z', ...over })

// Production on 2026-12-14: AI $4.32 this month from the ledger, nothing entered by hand, no limits.
const production = (over: Partial<BudgetInput> = {}): BudgetInput => ({
  now: NOW,
  settings: DEFAULT_BUDGET_SETTINGS,
  live: { ai: { byMonth: { '2026-11': 45, '2026-12': 432 }, asOf: '2026-12-14T19:00:00Z' }, ads: null },
  amounts: [],
  entries: [],
  ...over,
})
const line = (view: ReturnType<typeof buildBudget>, key: string) => view.lines.find((l) => l.key === key)!

describe('the categories', () => {
  it('are the eight on the brief, with only AI and Ads read live', () => {
    expect(CATEGORIES.map((c) => c.key)).toEqual([...CATEGORY_KEYS])
    expect(CATEGORIES.filter((c) => c.live).map((c) => c.key)).toEqual(['ads', 'ai'])
  })
})

describe('monthClock', () => {
  it('reads the month in the home time zone, not UTC', () => {
    // 05:00 UTC on 1 January is still 31 December in Los Angeles.
    expect(monthClock(new Date('2027-01-01T05:00:00Z'))).toMatchObject({ month: '2026-12', today: '2026-12-31', daysInMonth: 31 })
    expect(monthClock(NOW)).toMatchObject({ month: '2026-12', today: '2026-12-14', elapsedDays: 13.5 })
  })

  it('never counts less than one day gone, so the first hour cannot blow up a run rate', () => {
    expect(monthClock(new Date('2026-12-01T09:00:00Z')).elapsedDays).toBe(1)
    expect(monthClock(new Date('2027-02-10T20:00:00Z')).daysInMonth).toBe(28)
  })
})

describe('projectLive', () => {
  it('is month to date over the days gone, times the days in the month', () => {
    expect(projectLive(432, { elapsedDays: 13.5, daysInMonth: 31 })).toBe(992)
    expect(projectLive(0, { elapsedDays: 13.5, daysInMonth: 31 })).toBe(0)
  })
})

describe('buildBudget', () => {
  it('shows production today: AI live, Ads not available, six categories not entered, nothing as zero', () => {
    const view = buildBudget(production())
    expect(view).toMatchObject({ month: '2026-12', isCurrent: true, monthLabel: 'Dec 2026' })
    expect(line(view, 'ai')).toMatchObject({ mode: 'live', spentCents: 432, limitCents: null, leftCents: null, percent: null, over: false, asOf: '2026-12-14T19:00:00Z' })
    expect(line(view, 'ads')).toMatchObject({ mode: 'unavailable', spentCents: null })
    for (const key of ['hosting', 'database', 'email', 'payments', 'tools', 'other']) expect(line(view, key)).toMatchObject({ mode: 'not_entered', spentCents: null })
    expect(view.totals).toEqual({ spentCents: 432, limitCents: null, leftCents: null, percent: null, over: false })
    expect(view.staleCategories).toEqual(['Hosting', 'Database', 'Email', 'Payment fees', 'Domains and tools', 'Other'])
    expect(view.overCategories).toEqual([])
  })

  it('adds one-off entries to the base and counts a category with only entries as entered', () => {
    const view = buildBudget(production({ amounts: [amount('hosting', 2_000)], entries: [entry(), entry({ id: 'e2', category: 'hosting', cents: 500 }), entry({ id: 'e3', category: 'ai', cents: 10_000, vendor: 'Claude plan' })] }))
    expect(line(view, 'hosting')).toMatchObject({ mode: 'by_hand', baseCents: 2_000, entriesCents: 500, spentCents: 2_500, enteredBy: 'p1' })
    expect(line(view, 'tools')).toMatchObject({ mode: 'by_hand', baseCents: null, spentCents: 1_800, entryCount: 1 })
    expect(line(view, 'ai')).toMatchObject({ mode: 'live', baseCents: 432, spentCents: 10_432 })
    expect(view.staleCategories).not.toContain('Domains and tools')
    expect(view.entries.map((e) => e.id)).toEqual(['e3', 'e1', 'e2'])
  })

  it('treats a typed zero as entered, and nothing typed as not entered', () => {
    const view = buildBudget(production({ amounts: [amount('other', 0)] }))
    expect(line(view, 'other')).toMatchObject({ mode: 'by_hand', spentCents: 0 })
    expect(view.staleCategories).not.toContain('Other')
  })

  it('says over in the numbers when spend passes the limit, and left when it has not', () => {
    const view = buildBudget(production({ settings: { limits: { ai: 400, hosting: 5_000, email: 2_000 }, agreedLimitCents: null }, amounts: [amount('hosting', 2_000)] }))
    expect(line(view, 'ai')).toMatchObject({ over: true, leftCents: -32, percent: 108 })
    expect(line(view, 'hosting')).toMatchObject({ over: false, leftCents: 3_000, percent: 40 })
    // A limit with nothing entered has no left and no percent: it is not "all of it left".
    expect(line(view, 'email')).toMatchObject({ limitCents: 2_000, spentCents: null, leftCents: null, percent: null, over: false })
    expect(view.overCategories).toEqual(['AI'])
    expect(view.totals).toEqual({ spentCents: 2_432, limitCents: 7_400, leftCents: 4_968, percent: 32, over: false })
  })

  it('falls back to a by-hand amount when a live read is down, and says so', () => {
    const view = buildBudget(production({ live: { ai: null, ads: null }, amounts: [amount('ads', 15_000)] }))
    expect(line(view, 'ads')).toMatchObject({ mode: 'by_hand', spentCents: 15_000, liveDown: true })
    expect(line(view, 'ai')).toMatchObject({ mode: 'unavailable', spentCents: null })
    expect(view.staleCategories).not.toContain('AI')
    expect(view.projection).toBeNull()
  })

  it('lets the live number win over a by-hand amount for the same month', () => {
    const view = buildBudget(production({ amounts: [amount('ai', 99_999)] }))
    expect(line(view, 'ai')).toMatchObject({ mode: 'live', spentCents: 432, liveDown: false })
  })

  it('projects only the live categories and takes by-hand amounts as entered', () => {
    const view = buildBudget(production({ live: { ai: { byMonth: { '2026-12': 432 }, asOf: null }, ads: { byMonth: { '2026-12': 2_700 }, asOf: null } }, amounts: [amount('hosting', 2_000)], entries: [entry()] }))
    // AI 432 -> 992, Ads 2700 -> 6200, Hosting 2000 as entered, the one-off 1800 as entered.
    expect(view.projection).toEqual({ cents: 992 + 6_200 + 2_000 + 1_800, from: ['Ads', 'AI'] })
    expect(line(view, 'hosting').projectedCents).toBe(2_000)
  })

  it('makes every by-hand category not available when the stored spend cannot be read', () => {
    const view = buildBudget(production({ amounts: null, entries: null }))
    expect(line(view, 'hosting')).toMatchObject({ mode: 'unavailable', spentCents: null })
    expect(view.staleCategories).toEqual([])
    expect(line(view, 'ai').spentCents).toBe(432)
  })

  it('shows no limit, rather than a wrong one, when the settings cannot be read', () => {
    const view = buildBudget(production({ settings: null }))
    expect(view.totals.limitCents).toBeNull()
    expect(line(view, 'ai').limitCents).toBeNull()
  })

  it('lists six months oldest first, each with what is known and what is missing', () => {
    const view = buildBudget(production({ amounts: [amount('hosting', 2_000, '2026-11')], entries: [entry({ spentOn: '2026-11-20' })] }))
    expect(view.history).toHaveLength(HISTORY_MONTHS)
    expect(view.history.map((m) => m.key)).toEqual(['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'])
    const nov = view.history[4]
    expect(nov).toMatchObject({ label: 'Nov 2026', toDate: false, totalCents: 45 + 2_000 + 1_800 })
    expect(nov.byCategory).toMatchObject({ ai: 45, hosting: 2_000, tools: 1_800, ads: null, email: null })
    expect(nov.missing).toEqual(['Database', 'Ads', 'Email', 'Payment fees', 'Other'])
    // A month the live source has nothing for is a real zero for that source.
    expect(view.history[0]).toMatchObject({ totalCents: 0, toDate: false })
    expect(view.history[5].toDate).toBe(true)
  })

  it('shows a past month in full, with no projection, and ignores a month outside the window', () => {
    const past = buildBudget(production({ month: '2026-11' }))
    expect(past).toMatchObject({ month: '2026-11', isCurrent: false, projection: null, currentMonth: '2026-12' })
    expect(line(past, 'ai')).toMatchObject({ spentCents: 45, projectedCents: 45 })
    expect(buildBudget(production({ month: '2024-01' })).month).toBe('2026-12')
    expect(buildBudget(production({ month: 'nonsense' })).month).toBe('2026-12')
  })
})

describe('pickMonth and isMonthKey', () => {
  it('accept only a real month inside the window', () => {
    expect(pickMonth('2026-11', ['2026-11', '2026-12'])).toBe('2026-11')
    expect(pickMonth(undefined, ['2026-11', '2026-12'])).toBe('2026-12')
    expect(isMonthKey('2026-12')).toBe(true)
    expect(isMonthKey('2026-13')).toBe(false)
    expect(isMonthKey('2026-1')).toBe(false)
  })
})

describe('needsBoth', () => {
  it('flags an entry above the agreed limit, and nothing when no limit is agreed', () => {
    expect(needsBoth(50_001, 50_000)).toBe(true)
    expect(needsBoth(50_000, 50_000)).toBe(false)
    expect(needsBoth(9_999_999, null)).toBe(false)
  })
})

describe('netAfterSpend', () => {
  it('is net revenue minus spend, and nothing when either is not known', () => {
    expect(netAfterSpend(44_100, 432)).toBe(43_668)
    expect(netAfterSpend(100, 500)).toBe(-400)
    expect(netAfterSpend(null, 432)).toBeNull()
    expect(netAfterSpend(44_100, null)).toBeNull()
  })
})

describe('parseDollars', () => {
  it('reads dollars as typed, tells blank from wrong, and never guesses', () => {
    expect(parseDollars('1,250')).toBe(125_000)
    expect(parseDollars(' $19.99 ')).toBe(1_999)
    expect(parseDollars('0')).toBe(0)
    expect(parseDollars('')).toBeNull()
    expect(parseDollars('   ')).toBeNull()
    expect(parseDollars('twenty')).toBeNaN()
    expect(parseDollars('-5')).toBeNaN()
    expect(parseDollars('1.999')).toBeNaN()
  })
})

describe('the stored settings', () => {
  it('fall back to the defaults for a missing row or broken JSON, and drop only a bad limit', () => {
    expect(parseBudgetSettings(null)).toEqual(DEFAULT_BUDGET_SETTINGS)
    expect(parseBudgetSettings('{not json')).toEqual(DEFAULT_BUDGET_SETTINGS)
    expect(parseBudgetSettings(JSON.stringify({ limits: { ai: 5_000, hosting: -1, bogus: 3 }, agreedLimitCents: 50_000 }))).toEqual({ limits: { ai: 5_000 }, agreedLimitCents: 50_000 })
    expect(parseBudgetSettings(JSON.stringify({ agreedLimitCents: 'lots' })).agreedLimitCents).toBeNull()
  })

  it('turn a form into settings: a blank limit is dropped, a typed zero is kept', () => {
    const all = Object.fromEntries(CATEGORY_KEYS.map((k) => [k, null])) as Record<string, number | null>
    const parsed = budgetSettingsSchema.parse({ limits: { ...all, ai: 5_000, other: 0 }, agreedLimitCents: null })
    expect(settingsFromForm(parsed)).toEqual({ limits: { ai: 5_000, other: 0 }, agreedLimitCents: null })
  })

  it('refuse an amount that is not one, below zero or absurd', () => {
    const all = Object.fromEntries(CATEGORY_KEYS.map((k) => [k, null]))
    expect(budgetSettingsSchema.safeParse({ limits: { ...all, ai: Number.NaN }, agreedLimitCents: null }).success).toBe(false)
    expect(budgetSettingsSchema.safeParse({ limits: { ...all, ai: -1 }, agreedLimitCents: null }).success).toBe(false)
    expect(budgetSettingsSchema.safeParse({ limits: all, agreedLimitCents: 100_000_001 }).success).toBe(false)
    expect(budgetSettingsSchema.safeParse({ limits: { ...all, bogus: 5 }, agreedLimitCents: null }).success).toBe(false)
  })
})

describe('the form schemas', () => {
  it('take a month of amounts, where null clears one', () => {
    expect(monthAmountsSchema.safeParse({ month: '2026-12', amounts: [{ category: 'hosting', cents: 2_000, note: ' Pro plan ' }, { category: 'email', cents: null, note: '' }] })).toMatchObject({ success: true, data: { amounts: [{ note: 'Pro plan' }, { cents: null }] } })
    expect(monthAmountsSchema.safeParse({ month: '2026-13', amounts: [{ category: 'hosting', cents: 1, note: '' }] }).success).toBe(false)
    expect(monthAmountsSchema.safeParse({ month: '2026-12', amounts: [{ category: 'rent', cents: 1, note: '' }] }).success).toBe(false)
    expect(monthAmountsSchema.safeParse({ month: '2026-12', amounts: [{ category: 'hosting', cents: Number.NaN, note: '' }] }).success).toBe(false)
  })

  it('take a one-off entry only with a real date, a vendor and an amount above zero', () => {
    const good = { id: null, spentOn: '2026-12-05', category: 'tools', vendor: 'Namecheap', cents: 1_800, note: '' }
    expect(spendEntrySchema.safeParse(good).success).toBe(true)
    expect(spendEntrySchema.safeParse({ ...good, spentOn: '2026-02-30' }).success).toBe(false)
    expect(spendEntrySchema.safeParse({ ...good, vendor: '  ' }).success).toBe(false)
    expect(spendEntrySchema.safeParse({ ...good, cents: 0 }).success).toBe(false)
    expect(spendEntrySchema.safeParse({ ...good, cents: null }).success).toBe(false)
    expect(spendEntrySchema.safeParse({ ...good, id: 'not-an-id' }).success).toBe(false)
  })
})

describe('stored rows', () => {
  it('are read when whole and skipped when not', () => {
    expect(toMonthAmount({ month: '2026-12', category: 'hosting', amount_cents: 2_000, note: null, entered_by: 'p1', entered_at: '2026-12-02T18:00:00Z' })).toEqual(amount('hosting', 2_000))
    expect(toMonthAmount({ month: '2026-12', category: 'rent', amount_cents: 2_000 })).toBeNull()
    expect(toMonthAmount({ month: '2026-12', category: 'hosting', amount_cents: '2000' })).toBeNull()
    expect(toSpendEntry({ id: 'e1', spent_on: '2026-12-05', category: 'tools', vendor: 'Namecheap', amount_cents: 1_800, note: null, created_by: 'p1', created_at: '2026-12-05T18:00:00Z', updated_by: null, updated_at: null })).toEqual(entry())
    expect(toSpendEntry({ id: 'e1', spent_on: '2026-12-05', category: 'tools', vendor: 'x', amount_cents: 1, created_by: 'p1', created_at: 'a', updated_by: 'p2', updated_at: 'b' })).toMatchObject({ enteredBy: 'p2', enteredAt: 'b' })
    expect(toSpendEntry({ id: 'e1', spent_on: 'soon', category: 'tools', amount_cents: 1 })).toBeNull()
  })
})

describe('the live reads', () => {
  it('sum the AI ledger by home-zone month, to the cent', () => {
    const read = aiCostByMonth([
      { at: '2026-12-01T07:30:00Z', usd: 1.01 }, // still 30 November in Los Angeles
      { at: '2026-12-01T09:00:00Z', usd: 2.1 },
      { at: '2026-12-14T19:00:00Z', usd: 2.2155 },
    ])
    expect(read).toEqual({ byMonth: { '2026-11': 101, '2026-12': 432 }, asOf: '2026-12-14T19:00:00Z' })
    expect(aiCostByMonth([])).toEqual({ byMonth: {}, asOf: null })
  })

  it('refuse a ledger row it cannot read rather than pass a short sum', () => {
    expect(() => aiCostByMonth([{ at: '2026-12-01T09:00:00Z', usd: Number.NaN }])).toThrow()
    expect(() => aiCostByMonth([{ at: 'never', usd: 1 }])).toThrow()
  })

  it('turn Google ad cost by day into cents by month, and answer nothing for no rows', () => {
    expect(adCostByMonth([{ date: '20261130', cost: 12.5 }, { date: '20261201', cost: 10.004 }, { date: '20261213', cost: 16.999 }, { date: '(other)', cost: 99 }])).toEqual({ byMonth: { '2026-11': 1_250, '2026-12': 2_700 }, asOf: '2026-12-13T12:00:00Z' })
    expect(adCostByMonth([])).toBeNull()
    expect(adCostByMonth([{ date: '(other)', cost: 5 }])).toBeNull()
  })
})
