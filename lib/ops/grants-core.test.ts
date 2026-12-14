import { describe, expect, it } from 'vitest'
import {
  EMPTY_DETAILS,
  GRANT_STAGES,
  buildDeadlines,
  buildGrantRows,
  daysBetween,
  detailsFromForm,
  effectiveStage,
  grantFormSchema,
  groupByStage,
  isGrantKind,
  parseDetailsRow,
  parseDollars,
  summarizeGrants,
  type GrantDealIn,
  type GrantDetails,
  type GrantTaskIn,
} from './grants-core'

const TODAY = '2026-12-14'
const deal = (over: Partial<GrantDealIn> & { id: string }): GrantDealIn => ({ title: over.id, kind: 'grant', status: 'open', valueDollars: 0, deadline: null, closedOn: null, ...over })
const det = (over: Partial<GrantDetails>): GrantDetails => ({ ...EMPTY_DETAILS, ...over })
const build = (deals: GrantDealIn[], details: Record<string, GrantDetails> = {}, tasks: GrantTaskIn[] = []) =>
  buildGrantRows({ deals, details: new Map(Object.entries(details)), tasks, today: TODAY })

describe('stages', () => {
  it('holds the two lanes with the stages the COO asked for', () => {
    expect(GRANT_STAGES.grant.map((s) => s.label)).toEqual(['Researching', 'Preparing', 'Submitted', 'Awarded', 'Reporting', 'Declined'])
    expect(GRANT_STAGES.sponsorship.map((s) => s.label)).toEqual(['Lead', 'Pitched', 'Negotiating', 'Committed', 'Paid', 'Declined'])
    expect(GRANT_STAGES.grant.filter((s) => s.kind === 'won').map((s) => s.id)).toEqual(['awarded', 'reporting'])
    expect(GRANT_STAGES.sponsorship.filter((s) => s.kind === 'won').map((s) => s.id)).toEqual(['committed', 'paid'])
    expect(isGrantKind('grant') && isGrantKind('sponsorship')).toBe(true)
    expect(isGrantKind('donation')).toBe(false)
  })

  it('lets the Deal win when the stored stage no longer fits its status', () => {
    expect(effectiveStage('grant', 'submitted', 'open').id).toBe('submitted')
    expect(effectiveStage('grant', 'submitted', 'won').id).toBe('awarded')
    expect(effectiveStage('grant', 'reporting', 'won').id).toBe('reporting')
    expect(effectiveStage('grant', 'awarded', 'lost').id).toBe('declined')
    expect(effectiveStage('sponsorship', 'paid', 'open').id).toBe('lead')
  })

  it('reads a Deal with no details row from its status alone', () => {
    expect(effectiveStage('grant', null, 'open').id).toBe('researching')
    expect(effectiveStage('sponsorship', undefined, 'won').id).toBe('committed')
    expect(effectiveStage('grant', 'nonsense', 'open').id).toBe('researching')
  })
})

describe('parseDetailsRow', () => {
  it('reads a stored row and sorts its report dates', () => {
    const d = parseDetailsRow({
      stage: 'submitted', funder: 'Meyer Trust', awarded_cents: '1500000', decision_expected: '2027-03-01',
      reports: [{ due: '2027-12-01', done: false }, { due: '2027-06-01', done: true }],
      restricted: true, entity: 'foundation', links: [{ label: 'Budget', url: 'https://example.org/b' }], note: 'n',
    })
    expect(d).toEqual({
      stage: 'submitted', funder: 'Meyer Trust', awardedCents: 1_500_000, decisionExpected: '2027-03-01',
      reports: [{ due: '2027-06-01', done: true }, { due: '2027-12-01', done: false }],
      restricted: true, entity: 'foundation', links: [{ label: 'Budget', url: 'https://example.org/b' }], note: 'n',
    })
  })

  it('drops only the broken parts, and never keeps an unsafe link', () => {
    const d = parseDetailsRow({ stage: 'preparing', awarded_cents: -5, decision_expected: 'soon', reports: [{ due: 'x' }, null, { due: '2027-01-31' }], restricted: 'yes', entity: 'inc', links: [{ url: 'javascript:alert(1)' }, { url: 'https://ok.example' }] })
    expect(d).toMatchObject({ stage: 'preparing', awardedCents: null, decisionExpected: null, restricted: null, entity: null })
    expect(d.reports).toEqual([{ due: '2027-01-31', done: false }])
    expect(d.links).toEqual([{ label: 'Document', url: 'https://ok.example' }])
    expect(parseDetailsRow(null)).toEqual(EMPTY_DETAILS)
  })
})

describe('the form', () => {
  const raw = {
    dealId: '', kind: 'grant', title: '  Community Fund 2027 ', funder: 'Meyer Trust', requested: '$25,000', awarded: '', stage: 'preparing',
    deadline: '2027-01-15', decisionExpected: '', restricted: 'no', entity: 'foundation',
    reports: [{ due: '', done: false }, { due: '2027-12-01', done: false }, { due: '2027-06-01', done: true }],
    links: [{ label: '', url: '' }, { label: 'Draft', url: 'https://docs.example/draft' }], note: '',
  }

  it('reads dollars as typed, and tells empty from wrong', () => {
    expect(parseDollars('$25,000')).toBe(2_500_000)
    expect(parseDollars('12.5')).toBe(1250)
    expect(parseDollars('  ')).toBeNull()
    expect(parseDollars('lots')).toBeUndefined()
    expect(parseDollars('-5')).toBeUndefined()
    expect(parseDollars('999999999999')).toBeUndefined()
  })

  it('cleans a filled form and turns it into the stored details', () => {
    const form = grantFormSchema.parse(raw)
    expect(form).toMatchObject({ dealId: null, title: 'Community Fund 2027', requested: 2_500_000, awarded: null, deadline: '2027-01-15', decisionExpected: null, restricted: false, entity: 'foundation' })
    expect(detailsFromForm(form, 'preparing')).toEqual({
      stage: 'preparing', funder: 'Meyer Trust', awardedCents: null, decisionExpected: null,
      reports: [{ due: '2027-06-01', done: true }, { due: '2027-12-01', done: false }],
      restricted: false, entity: 'foundation', links: [{ label: 'Draft', url: 'https://docs.example/draft' }], note: '',
    })
  })

  it('refuses a missing name, a wrong amount, a made-up date and an unsafe link', () => {
    expect(grantFormSchema.safeParse({ ...raw, title: '  ' }).success).toBe(false)
    expect(grantFormSchema.safeParse({ ...raw, requested: 'about 5k' }).success).toBe(false)
    expect(grantFormSchema.safeParse({ ...raw, deadline: '2027-02-30' }).success).toBe(false)
    expect(grantFormSchema.safeParse({ ...raw, links: [{ label: 'x', url: 'javascript:alert(1)' }] }).success).toBe(false)
    expect(grantFormSchema.safeParse({ ...raw, kind: 'donation' }).success).toBe(false)
    expect(grantFormSchema.safeParse({ ...raw, dealId: 'not-an-id' }).success).toBe(false)
  })

  it('keeps no decision date on a sponsorship', () => {
    const form = grantFormSchema.parse({ ...raw, kind: 'sponsorship', decisionExpected: '2027-02-01' })
    expect(detailsFromForm(form, 'pitched').decisionExpected).toBeNull()
  })
})

describe('buildGrantRows', () => {
  it('counts the awarded amount when there is one, else the amount asked for, and nothing until won', () => {
    const rows = build(
      [deal({ id: 'a', status: 'won', valueDollars: 25_000 }), deal({ id: 'b', status: 'won', valueDollars: 10_000 }), deal({ id: 'c', valueDollars: 5000 })],
      { a: det({ stage: 'awarded', awardedCents: 2_000_000 }) },
    )
    const by = Object.fromEntries(rows.map((r) => [r.id, r]))
    expect(by.a).toMatchObject({ requestedCents: 2_500_000, wonCents: 2_000_000 })
    expect(by.b).toMatchObject({ wonCents: 1_000_000 })
    expect(by.b.stage.id).toBe('awarded')
    expect(by.c.wonCents).toBeNull()
    expect(by.a.href).toBe('/admin/crm/pipeline/a')
  })

  it('shows the soonest follow-up as the next step and flags a late one', () => {
    const rows = build([deal({ id: 'a' }), deal({ id: 'b' })], {}, [
      { dealId: 'a', title: 'No date', dueOn: null },
      { dealId: 'a', title: 'Call the program officer', dueOn: '2026-12-10' },
      { dealId: 'a', title: 'Later', dueOn: '2027-01-05' },
    ])
    const by = Object.fromEntries(rows.map((r) => [r.id, r]))
    expect(by.a.nextStep).toEqual({ title: 'Call the program officer', dueOn: '2026-12-10', overdue: true })
    expect(by.a.late).toEqual(['Follow-up is late'])
    expect(by.b.nextStep).toBeNull()
    expect(by.b.late).toEqual([])
  })

  it('flags a deadline only while the thing it is for has not happened', () => {
    const rows = build(
      [
        deal({ id: 'prep', deadline: '2026-12-01' }),
        deal({ id: 'sent', deadline: '2026-12-01' }),
        deal({ id: 'won', status: 'won', deadline: '2026-12-01' }),
        deal({ id: 'done', status: 'won' }),
        deal({ id: 'spo', kind: 'sponsorship', deadline: '2026-12-01' }),
      ],
      {
        prep: det({ stage: 'preparing' }),
        sent: det({ stage: 'submitted', decisionExpected: '2026-12-05' }),
        won: det({ stage: 'reporting', reports: [{ due: '2026-11-30', done: false }] }),
        done: det({ stage: 'reporting', reports: [{ due: '2026-11-30', done: true }] }),
      },
    )
    const late = Object.fromEntries(rows.map((r) => [r.id, r.late]))
    expect(late).toEqual({ prep: ['Application deadline passed'], sent: ['Decision is overdue'], won: ['Report is late'], done: [], spo: ['Commit date passed'] })
  })

  it('groups a lane by stage in stage order, every stage listed', () => {
    const rows = build([deal({ id: 'a' }), deal({ id: 'b', status: 'lost' }), deal({ id: 's', kind: 'sponsorship' })], { a: det({ stage: 'submitted' }) })
    const groups = groupByStage(rows, 'grant')
    expect(groups.map((g) => [g.stage.id, g.rows.map((r) => r.id)])).toEqual([['researching', []], ['preparing', []], ['submitted', ['a']], ['awarded', []], ['reporting', []], ['declined', ['b']]])
    expect(groupByStage(rows, 'sponsorship')[0]!.rows.map((r) => r.id)).toEqual(['s'])
  })
})

describe('deadlines and the top numbers', () => {
  const rows = build(
    [
      deal({ id: 'late', title: 'Late app', deadline: '2026-12-10', valueDollars: 1000 }),
      deal({ id: 'soon', title: 'Soon app', deadline: '2027-01-10', valueDollars: 5000 }),
      deal({ id: 'far', title: 'Far app', deadline: '2027-06-01' }),
      deal({ id: 'out', title: 'Out', deadline: '2026-11-01', valueDollars: 20_000 }),
      deal({ id: 'won', title: 'Won', status: 'won', valueDollars: 15_000, closedOn: '2026-12-02' }),
      deal({ id: 'old', title: 'Old win', status: 'won', valueDollars: 9000, closedOn: '2025-05-01' }),
      deal({ id: 'no', title: 'No', status: 'lost', valueDollars: 7000 }),
      deal({ id: 'spo', title: 'Acme', kind: 'sponsorship', valueDollars: 3000, deadline: '2026-12-20' }),
      deal({ id: 'paid', title: 'Bolt', kind: 'sponsorship', status: 'won', valueDollars: 2500, closedOn: '2026-12-12' }),
    ],
    {
      soon: det({ stage: 'preparing' }),
      out: det({ stage: 'submitted', decisionExpected: '2027-02-01' }),
      won: det({ stage: 'reporting', awardedCents: 1_200_000, reports: [{ due: '2027-01-05', done: false }, { due: '2026-12-01', done: true }, { due: '2027-11-01', done: false }] }),
      spo: det({ stage: 'negotiating' }),
      paid: det({ stage: 'paid' }),
    },
  )
  const deadlines = buildDeadlines(rows, TODAY)

  it('lists what is late and what falls in the next 90 days, soonest first', () => {
    expect(daysBetween('2026-12-14', '2027-03-14')).toBe(90)
    expect(deadlines.map((d) => [d.dealId, d.what, d.date, d.daysAway])).toEqual([
      ['late', 'application', '2026-12-10', -4],
      ['spo', 'commitment', '2026-12-20', 6],
      ['won', 'report', '2027-01-05', 22],
      ['soon', 'application', '2027-01-10', 27],
      ['out', 'decision', '2027-02-01', 49],
    ])
    expect(deadlines[0]).toMatchObject({ label: 'Application deadline', title: 'Late app', href: '/admin/crm/pipeline/late' })
  })

  it('adds up won, pending and due soon over all time', () => {
    expect(summarizeGrants(rows, deadlines, null)).toEqual({
      wonCents: 1_200_000 + 900_000 + 250_000,
      wonCount: 3,
      pendingCents: 2_000_000 + 300_000,
      pendingCount: 2,
      openCount: 5,
      nextDeadline: { label: 'Expected to commit by: Acme', date: '2026-12-20' },
      dueSoonCount: 1,
      reportsDue: 1,
      lateCount: 1,
    })
  })

  it('counts only what was won inside the year-one window', () => {
    const n = summarizeGrants(rows, deadlines, { start: '2026-12-01', end: '2027-11-30' })
    expect(n).toMatchObject({ wonCents: 1_200_000 + 250_000, wonCount: 2 })
    expect(summarizeGrants(rows, deadlines, { start: '2027-01-01', end: '2027-12-31' }).wonCents).toBe(0)
  })

  it('is all zeroes and no deadline when nothing is tracked', () => {
    expect(summarizeGrants([], [], null)).toEqual({ wonCents: 0, wonCount: 0, pendingCents: 0, pendingCount: 0, openCount: 0, nextDeadline: null, dueSoonCount: 0, reportsDue: 0, lateCount: 0 })
  })
})
