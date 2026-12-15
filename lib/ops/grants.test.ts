import { beforeEach, describe, expect, it, vi } from 'vitest'

// The loader against a fake database: Frequency's own Deals, the details table (which may not exist yet),
// the follow-ups and the goals settings.

type Row = Record<string, unknown>
type Err = { message: string; code?: string }
const state: {
  deals: Row[]
  dealsError: Err | null
  details: Row[]
  detailsError: Err | null
  tasks: Row[]
  tasksError: Err | null
  upserts: Row[]
  rootId: string | null
  settings: unknown
  settingsThrow: boolean
} = { deals: [], dealsError: null, details: [], detailsError: null, tasks: [], tasksError: null, upserts: [], rootId: 'root', settings: null, settingsThrow: false }

function query(table: string) {
  const filters: [string, unknown][] = []
  let upserted = false
  const q = {
    select: () => q,
    eq: (k: string, v: unknown) => (filters.push([k, v]), q),
    in: (k: string, v: readonly string[]) => (filters.push([k, v]), q),
    limit: () => q,
    upsert: (row: Row) => {
      upserted = true
      state.upserts.push(row)
      return q
    },
    then: (resolve: (r: { data: Row[] | null; error: Err | null }) => unknown) => {
      const match = (rows: Row[]) => rows.filter((r) => filters.every(([k, v]) => (Array.isArray(v) ? v.includes(r[k] as string) : r[k] === v)))
      if (table === 'crm_deals') return resolve(state.dealsError ? { data: null, error: state.dealsError } : { data: match(state.deals), error: null })
      if (table === 'ops_grant_details') return resolve(state.detailsError ? { data: null, error: state.detailsError } : { data: upserted ? [] : match(state.details), error: null })
      if (table === 'crm_tasks') return resolve(state.tasksError ? { data: null, error: state.tasksError } : { data: match(state.tasks), error: null })
      throw new Error(`unexpected table ${table}`)
    },
  }
  return q
}

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: (t: string) => query(t) }) }))
vi.mock('@/lib/spaces/store', () => ({ loadRootSpaceId: async () => state.rootId }))
vi.mock('./goals', () => ({
  readGoalsSettings: async () => {
    if (state.settingsThrow) throw new Error('down')
    return state.settings
  },
}))

import { DEFAULT_GOALS_SETTINGS } from './goals-core'
import { EMPTY_DETAILS } from './grants-core'
import { loadGrants, loadGrantsSummary, saveGrantDetails } from './grants'

const NOW = new Date('2026-12-14T20:00:00Z')
const MISSING: Err = { message: "Could not find the table 'public.ops_grant_details' in the schema cache", code: 'PGRST205' }
const dealRow = (over: Row): Row => ({ space_id: 'root', source: 'grant', status: 'open', value: 0, expected_close_date: null, closed_at: null, updated_at: '2026-12-01T00:00:00Z', ...over })

beforeEach(() => {
  Object.assign(state, { deals: [], dealsError: null, details: [], detailsError: null, tasks: [], tasksError: null, upserts: [], rootId: 'root', settings: DEFAULT_GOALS_SETTINGS, settingsThrow: false })
})

describe('loadGrantsSummary', () => {
  it('is available with honest zeroes when nothing is tracked, as in production today', async () => {
    state.deals = [dealRow({ id: 'x', source: 'flowweb', title: 'A sales lead', value: 441, status: 'won' })]
    expect(await loadGrantsSummary({ now: NOW })).toEqual({ wonCents: 0, targetCents: 2_500_000, pendingCents: 0, openCount: 0, nextDeadline: null, dueSoonCount: 0, available: true, href: '/admin/grants' })
  })

  it('says not available, with no numbers, when the Deals cannot be read', async () => {
    state.dealsError = { message: 'down' }
    expect(await loadGrantsSummary({ now: NOW })).toEqual({ wonCents: null, targetCents: 2_500_000, pendingCents: null, openCount: null, nextDeadline: null, dueSoonCount: null, available: false, href: '/admin/grants' })
    state.dealsError = null
    state.rootId = null
    expect((await loadGrantsSummary({ now: NOW })).available).toBe(false)
  })

  it('reads only the grant and sponsorship lanes on the platform Space', async () => {
    state.deals = [
      dealRow({ id: 'g', title: 'Community Fund', value: 25000, expected_close_date: '2027-01-10' }),
      dealRow({ id: 's', source: 'sponsorship', title: 'Acme', value: 5000, status: 'won', closed_at: '2026-12-10T20:00:00Z' }),
      dealRow({ id: 'other-space', space_id: 'elsewhere', title: 'Not ours', value: 9000, status: 'won' }),
      dealRow({ id: 'donation', source: 'donation', value: 100, status: 'won' }),
    ]
    state.details = [{ deal_id: 'g', stage: 'submitted', decision_expected: '2027-02-01' }]
    const s = await loadGrantsSummary({ now: NOW })
    expect(s).toMatchObject({ wonCents: 500_000, pendingCents: 2_500_000, openCount: 1, dueSoonCount: 0, available: true })
    expect(s.nextDeadline).toEqual({ label: 'Decision expected: Community Fund', date: '2027-02-01' })
  })
})

describe('loadGrants', () => {
  it('still shows each Deal, staged by its status, when the details table is not there yet', async () => {
    state.detailsError = MISSING
    state.deals = [dealRow({ id: 'g', title: 'Fund', value: 1000, expected_close_date: '2026-12-20' }), dealRow({ id: 'w', title: 'Won', value: 3000, status: 'won', closed_at: '2026-12-01T20:00:00Z' })]
    const view = await loadGrants({ now: NOW })
    expect(view).toMatchObject({ available: true, details: 'off', followUps: true })
    expect(view.rows.map((r) => [r.id, r.stage.id])).toEqual([['g', 'researching'], ['w', 'awarded']])
    expect(view.numbers).toMatchObject({ wonCents: 300_000, dueSoonCount: 1 })
    state.deals = []
    expect((await loadGrants({ now: NOW })).details).toBe('off')
  })

  it('tells a failed details or follow-up read apart from a missing table', async () => {
    state.deals = [dealRow({ id: 'g', title: 'Fund' })]
    state.detailsError = { message: 'timeout' }
    state.tasksError = { message: 'timeout' }
    const view = await loadGrants({ now: NOW })
    expect(view).toMatchObject({ available: true, details: 'error', followUps: false })
    expect(view.rows[0]!.nextStep).toBeNull()
  })

  it('shows the next follow-up on a Deal, by its home-zone day', async () => {
    state.deals = [dealRow({ id: 'g', title: 'Fund' })]
    state.tasks = [
      { deal_id: 'g', status: 'open', title: 'Send the budget', due_at: '2026-12-14T04:00:00Z' },
      { deal_id: 'g', status: 'done', title: 'Old', due_at: '2026-12-01T12:00:00Z' },
    ]
    const view = await loadGrants({ now: NOW })
    expect(view.rows[0]!.nextStep).toEqual({ title: 'Send the budget', dueOn: '2026-12-13', overdue: true })
  })

  it('counts won over year one once it has a start date, and over all time before then', async () => {
    state.deals = [
      dealRow({ id: 'a', title: 'Before', value: 1000, status: 'won', closed_at: '2026-06-01T20:00:00Z' }),
      dealRow({ id: 'b', title: 'During', value: 2000, status: 'won', closed_at: '2026-12-05T20:00:00Z' }),
    ]
    expect(await loadGrants({ now: NOW })).toMatchObject({ wonOver: { kind: 'all_time' }, numbers: { wonCents: 300_000 }, fiscalSponsor: { live: false, note: '' } })

    state.settings = { ...DEFAULT_GOALS_SETTINGS, yearOneStarts: '2026-12-01', targets: { grant: 5_000_000 }, grant: { wonCents: 0, fiscalSponsorLive: true, note: 'With Players Philanthropy' } }
    const running = await loadGrants({ now: NOW })
    expect(running.wonOver).toEqual({ kind: 'year_one', start: '2026-12-01', end: '2027-11-30' })
    expect(running.summary).toMatchObject({ wonCents: 200_000, targetCents: 5_000_000 })
    expect(running.fiscalSponsor).toEqual({ live: true, note: 'With Players Philanthropy' })

    state.settings = { ...DEFAULT_GOALS_SETTINGS, yearOneStarts: '2027-03-01' }
    expect(await loadGrants({ now: NOW })).toMatchObject({ wonOver: { kind: 'not_started', start: '2027-03-01' }, numbers: { wonCents: 300_000 } })
  })

  it('keeps the pipeline and blanks the fiscal sponsor line when the goals settings cannot be read', async () => {
    state.settingsThrow = true
    state.deals = [dealRow({ id: 'a', title: 'Won', value: 1000, status: 'won', closed_at: '2026-06-01T20:00:00Z' })]
    const view = await loadGrants({ now: NOW })
    expect(view).toMatchObject({ available: true, fiscalSponsor: null, wonOver: { kind: 'unreadable' } })
    expect(view.summary).toMatchObject({ wonCents: 100_000, targetCents: 2_500_000 })
  })
})

describe('saveGrantDetails', () => {
  const details = { ...EMPTY_DETAILS, stage: 'submitted', funder: 'Meyer Trust', awardedCents: null, reports: [{ due: '2027-06-01', done: false }] }

  it('upserts one row for the Deal', async () => {
    expect(await saveGrantDetails('deal-1', details, 'profile-1')).toBe('saved')
    expect(state.upserts).toHaveLength(1)
    expect(state.upserts[0]).toMatchObject({ deal_id: 'deal-1', stage: 'submitted', funder: 'Meyer Trust', awarded_cents: null, reports: [{ due: '2027-06-01', done: false }], note: null, updated_by: 'profile-1' })
  })

  it('answers off when the table is not there yet, and failed for any other error', async () => {
    state.detailsError = MISSING
    expect(await saveGrantDetails('deal-1', details, null)).toBe('off')
    state.detailsError = { message: 'timeout' }
    expect(await saveGrantDetails('deal-1', details, null)).toBe('failed')
  })
})
