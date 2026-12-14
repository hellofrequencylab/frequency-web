import { describe, expect, it } from 'vitest'
import {
  DECISION_AREAS,
  DECISION_LEVELS,
  aboveAgreedLimit,
  buildDecisions,
  decisionColumns,
  decisionFormSchema,
  parseDecisionFilters,
  reversalSchema,
  shiftDay,
  toDecision,
  type Decision,
} from './decisions-core'

const TODAY = '2026-12-14'
const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'

const stored = (over: Record<string, unknown> = {}) => ({
  id: 'd1',
  title: 'Move the weekly call to Tuesdays',
  decision: 'The weekly call is on Tuesdays from January.',
  why: 'More hosts can come.',
  level: 1,
  area: 'community',
  status: 'decided',
  decided_by: [A],
  decided_on: '2026-12-10',
  amount_cents: null,
  review_on: null,
  links: [],
  reversed_on: null,
  reversed_by: null,
  reversal_note: null,
  created_at: '2026-12-10T18:00:00Z',
  ...over,
})
const one = (over: Record<string, unknown> = {}): Decision => toDecision(stored(over))!

const form = (over: Record<string, unknown> = {}) => ({
  id: null,
  title: 'Raise the Founding Year price',
  decision: 'The Founding Year goes to $480 on March 1.',
  why: '',
  level: 2,
  area: 'money',
  status: 'proposed',
  decidedBy: [],
  decidedOn: '',
  amountCents: null,
  reviewOn: '',
  links: [{ label: '', url: '' }],
  ...over,
})

describe('the three levels', () => {
  it('carries the rule of each level in plain words, as the COO role writes them', () => {
    expect(DECISION_LEVELS.map((l) => l.level)).toEqual([1, 2, 3])
    expect(DECISION_LEVELS[0]!.rule).toMatch(/spending up to the agreed limit/)
    expect(DECISION_LEVELS[1]!.rule).toMatch(/pricing/)
    expect(DECISION_LEVELS[1]!.rule).toMatch(/spending above the agreed limit/)
    expect(DECISION_LEVELS[2]!.rule).toMatch(/Sacred Five/)
    expect(DECISION_LEVELS[0]!.needs).toBeNull()
    expect(DECISION_LEVELS[1]!.needs).toBe('Needs both of you')
  })

  it("lists the COO's six areas and the Janitor's one", () => {
    expect(DECISION_AREAS.map((a) => a.label)).toEqual(['Community and programs', 'Hosts and volunteers', 'Spaces and partners', 'Operations and systems', 'Money', 'Foundation', 'Product and brand'])
  })
})

describe('reading a stored decision', () => {
  it('drops a row it cannot understand rather than guess', () => {
    expect(toDecision(stored({ level: 4 }))).toBeNull()
    expect(toDecision(stored({ area: 'weather' }))).toBeNull()
    expect(toDecision(stored({ status: 'deleted' }))).toBeNull()
    expect(one().decidedBy).toEqual([A])
  })

  it('keeps only links a person may safely open', () => {
    const d = one({ links: [{ label: 'Notes', url: 'https://example.com/notes' }, { label: 'Bad', url: 'javascript:alert(1)' }] })
    expect(d.links).toEqual([{ label: 'Notes', url: 'https://example.com/notes' }])
  })
})

describe('the form', () => {
  it('takes a proposed decision with no date and nobody named', () => {
    expect(decisionFormSchema.safeParse(form()).success).toBe(true)
  })

  it('refuses a level 2 decision marked decided with one name, and takes it with two', () => {
    const alone = decisionFormSchema.safeParse(form({ status: 'decided', decidedOn: TODAY, decidedBy: [A] }))
    expect(alone.success).toBe(false)
    expect(alone.error!.issues.map((i) => i.message)).toContain('A level 2 decision is made by two people')
    expect(decisionFormSchema.safeParse(form({ status: 'decided', decidedOn: TODAY, decidedBy: [A, A] })).success).toBe(false)
    expect(decisionFormSchema.safeParse(form({ status: 'decided', decidedOn: TODAY, decidedBy: [A, B] })).success).toBe(true)
  })

  it('refuses a decided decision with no date or nobody named, at any level', () => {
    expect(decisionFormSchema.safeParse(form({ level: 1, status: 'decided', decidedBy: [A] })).success).toBe(false)
    expect(decisionFormSchema.safeParse(form({ level: 1, status: 'decided', decidedOn: TODAY })).success).toBe(false)
    expect(decisionFormSchema.safeParse(form({ level: 1, status: 'decided', decidedOn: TODAY, decidedBy: [A] })).success).toBe(true)
  })

  it('cannot set a decision to reversed: that is its own form, with a reason', () => {
    expect(decisionFormSchema.safeParse(form({ status: 'reversed' })).success).toBe(false)
    expect(reversalSchema.safeParse({ id: A, reversedOn: TODAY, note: '' }).success).toBe(false)
    expect(reversalSchema.safeParse({ id: A, reversedOn: TODAY, note: 'The price test lost.' }).success).toBe(true)
  })

  it('refuses a link that is not https, and an amount that is not a number', () => {
    expect(decisionFormSchema.safeParse(form({ links: [{ label: 'x', url: 'http://example.com' }] })).success).toBe(false)
    expect(decisionFormSchema.safeParse(form({ amountCents: Number.NaN })).success).toBe(false)
  })

  it('writes no date and no names while a decision is only proposed', () => {
    const parsed = decisionFormSchema.parse(form({ decidedOn: TODAY, decidedBy: [A, B] }))
    expect(decisionColumns(parsed)).toMatchObject({ status: 'proposed', decided_on: null, decided_by: [] })
    const made = decisionFormSchema.parse(form({ status: 'decided', decidedOn: TODAY, decidedBy: [A, B, A] }))
    expect(decisionColumns(made)).toMatchObject({ status: 'decided', decided_on: TODAY, decided_by: [A, B] })
  })
})

describe('the agreed spending limit', () => {
  it('flags a level 1 decision above the limit as a level 2 decision', () => {
    expect(aboveAgreedLimit({ level: 1, amountCents: 60_000 }, 50_000)).toBe(true)
    expect(aboveAgreedLimit({ level: 1, amountCents: 50_000 }, 50_000)).toBe(false)
  })

  it('flags nothing at level 2 or 3, with no amount, or when no limit is agreed', () => {
    expect(aboveAgreedLimit({ level: 2, amountCents: 60_000 }, 50_000)).toBe(false)
    expect(aboveAgreedLimit({ level: 1, amountCents: null }, 50_000)).toBe(false)
    expect(aboveAgreedLimit({ level: 1, amountCents: 60_000 }, null)).toBe(false)
  })
})

describe('the board', () => {
  const all = [
    one({ id: 'w1', status: 'proposed', level: 1, decided_on: null, decided_by: [], created_at: '2026-12-01T00:00:00Z' }),
    one({ id: 'w3', status: 'proposed', level: 3, decided_on: null, decided_by: [], created_at: '2026-12-05T00:00:00Z' }),
    one({ id: 'w2', status: 'proposed', level: 2, decided_on: null, decided_by: [], created_at: '2026-12-03T00:00:00Z' }),
    one({ id: 'recent', decided_on: '2026-12-10', area: 'money', level: 2 }),
    one({ id: 'old', decided_on: '2026-10-01', review_on: '2026-12-01' }),
    one({ id: 'undone', status: 'reversed', decided_on: '2026-12-02', reversed_on: '2026-12-09', review_on: '2026-12-05' }),
    one({ id: 'later', decided_on: '2026-11-20', review_on: '2027-03-01' }),
  ]

  it('puts waiting decisions first, the ones that need more than one person on top', () => {
    const board = buildDecisions(all, TODAY)
    expect(board.waitingList.map((d) => d.id)).toEqual(['w3', 'w2', 'w1'])
    expect(board.waiting).toBe(3)
    expect(board.waitingLevel2Plus).toBe(2)
  })

  it('counts what was decided in the last 30 days, and what is up for review', () => {
    const board = buildDecisions(all, TODAY)
    // recent, later and the one reversed since. Not the October one.
    expect(board.decided30d).toBe(3)
    // Only a decision that still stands comes up for review: the reversed one does not.
    expect(board.reviewList.map((d) => d.id)).toEqual(['old'])
    expect(board.upForReview).toBe(1)
  })

  it('logs decided and reversed newest first, and keeps the reversed one in the log', () => {
    expect(buildDecisions(all, TODAY).log.map((d) => d.id)).toEqual(['recent', 'undone', 'later', 'old'])
  })

  it('filters the log by level, area and status', () => {
    expect(buildDecisions(all, TODAY, parseDecisionFilters({ level: '2' })).log.map((d) => d.id)).toEqual(['recent'])
    expect(buildDecisions(all, TODAY, parseDecisionFilters({ area: 'money' })).log.map((d) => d.id)).toEqual(['recent'])
    expect(buildDecisions(all, TODAY, parseDecisionFilters({ status: 'reversed' })).log.map((d) => d.id)).toEqual(['undone'])
    expect(buildDecisions(all, TODAY, parseDecisionFilters({ status: 'proposed' })).log).toHaveLength(3)
  })

  it('reads an unknown filter as no filter', () => {
    expect(parseDecisionFilters({ level: '9', area: 'weather', status: 'deleted' })).toEqual({ level: null, area: null, status: null })
  })

  it('moves a day across a month and a year', () => {
    expect(shiftDay('2026-12-14', -30)).toBe('2026-11-14')
    expect(shiftDay('2026-12-31', 1)).toBe('2027-01-01')
  })
})
