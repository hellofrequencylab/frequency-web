import { beforeEach, describe, expect, it, vi } from 'vitest'

// The two loaders against a fake database, shaped like production on 2026-12-14, where neither table
// exists yet: the pages must still render, and no summary may show a made-up zero.

type Row = Record<string, unknown>
type Fail = { message: string; code?: string }
const MISSING = (t: string): Fail => ({ message: `Could not find the table 'public.${t}' in the schema cache`, code: 'PGRST205' })
const db: {
  tables: Record<string, Row[] | Fail>
  settings: Row | null
  settingsError: boolean
  insertError: Fail | null
  writes: { table: string; op: string; payload: unknown; filters: [string, unknown][] }[]
} = { tables: {}, settings: null, settingsError: false, insertError: null, writes: [] }

function query(table: string) {
  const state: { op: string; payload: unknown; filters: [string, unknown][] } = { op: 'select', payload: null, filters: [] }
  const answer = () => {
    const source = db.tables[table]
    if (source === undefined || !Array.isArray(source)) return { data: null, error: source ?? { message: 'unreadable' } }
    const match = (r: Row) => state.filters.every(([k, v]) => (Array.isArray(v) ? v.includes(r[k]) : r[k] === v))
    if (state.op === 'select') return { data: source.filter(match), error: null }
    if (state.op === 'insert' && db.insertError) return { data: null, error: db.insertError }
    db.writes.push({ table, ...state })
    if (state.op === 'insert') return { data: (state.payload as Row[]).map((_, i) => ({ id: `new-${i}` })), error: null }
    return { data: source.filter(match), error: null }
  }
  const chain: Record<string, unknown> = {}
  for (const m of ['select', 'order', 'limit']) chain[m] = () => chain
  for (const m of ['eq', 'in']) chain[m] = (k: string, v: unknown) => (state.filters.push([k, v]), chain)
  for (const op of ['insert', 'update']) chain[op] = (payload: unknown) => ((state.op = op), (state.payload = payload), chain)
  chain.then = (resolve: (v: unknown) => unknown) => Promise.resolve(answer()).then(resolve)
  return chain
}

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      if (table !== 'platform_settings') return query(table)
      return { select: () => ({ eq: () => ({ maybeSingle: async () => (db.settingsError ? { data: null, error: { message: 'down' } } : { data: db.settings, error: null }) }) }) }
    },
  }),
}))

import { loadDecisions, loadDecisionsSummary, reverseDecision, saveDecision } from './decisions'
import { decisionFormSchema } from './decisions-core'
import { addUsualVendors, loadVendors, loadVendorsSummary, markVendorReviewed, saveVendor, setVendorArchived } from './vendors'
import { USUAL_VENDORS, vendorFormSchema } from './vendors-core'

const NOW = new Date('2026-12-14T20:00:00Z')
const ANA = '11111111-1111-4111-8111-111111111111'
const BEN = '22222222-2222-4222-8222-222222222222'
const GONE = '33333333-3333-4333-8333-333333333333'
const D1 = '44444444-4444-4444-8444-444444444444'
const V1 = '55555555-5555-4555-8555-555555555555'

const decision = (over: Row = {}): Row => ({
  id: D1, title: 'Buy a camera', decision: 'Buy the camera for event photos.', why: null, level: 1, area: 'operations', status: 'decided',
  decided_by: [ANA], decided_on: '2026-12-10', amount_cents: 80_000, review_on: '2026-12-12', links: [], reversed_on: null, reversed_by: null, reversal_note: null, created_at: '2026-12-10T18:00:00Z', ...over,
})
const vendor = (over: Row = {}): Row => ({
  id: V1, name: 'Vercel', purpose: null, category: 'hosting', owner_profile_id: ANA, access: [{ profileId: GONE, name: '', level: 'admin' }], login_method: 'SSO', monthly_cost_cents: 2000,
  billing_day: 5, renews_on: '2026-12-20', plan: 'Pro', account_ref: null, status: 'active', notes: null, dashboard_url: null, last_reviewed_on: null, archived_at: null, ...over,
})

beforeEach(() => {
  db.settings = null
  db.settingsError = false
  db.insertError = null
  db.writes = []
  db.tables = {
    ops_decisions: MISSING('ops_decisions'),
    ops_vendors: MISSING('ops_vendors'),
    profiles: [
      { id: ANA, display_name: 'Ana', handle: 'ana', web_role: 'janitor' },
      { id: BEN, display_name: 'Ben', handle: 'ben', web_role: 'member' },
      { id: GONE, display_name: 'Gil', handle: 'gil', web_role: 'member' },
    ],
    team_members: [{ profile_id: BEN }],
  }
})

describe('before the migration is applied', () => {
  it('renders the decision log as off, with the Team still listed and no made-up zero in the summary', async () => {
    const view = await loadDecisions(undefined, NOW)
    expect(view.storage).toBe('off')
    expect(view.log).toEqual([])
    expect(view.people.map((p) => p.name)).toEqual(['Ana', 'Ben'])
    expect(await loadDecisionsSummary(NOW)).toEqual({ waiting: null, waitingLevel2Plus: null, decided30d: null, upForReview: null, available: false, href: '/admin/decisions' })
  })

  it('renders the vendor register as off, with no made-up zero in the summary', async () => {
    const view = await loadVendors(NOW)
    expect(view.storage).toBe('off')
    expect(view.rows).toEqual([])
    expect(await loadVendorsSummary(NOW)).toEqual({ active: null, renewals30d: null, singleAccess: null, staleReview: null, monthlyCostCents: null, available: false, href: '/admin/vendors' })
  })

  it('says off, and writes nothing, on every write', async () => {
    const d = decisionFormSchema.parse({ id: null, title: 'x', decision: 'y', why: '', level: 1, area: 'money', status: 'proposed', decidedBy: [], decidedOn: '', amountCents: null, reviewOn: '', links: [] })
    expect(await saveDecision(d, ANA, NOW)).toEqual({ ok: false, reason: 'off' })
    expect(await reverseDecision({ id: D1, reversedOn: '2026-12-14', note: 'no' }, ANA, NOW)).toEqual({ ok: false, reason: 'off' })
    expect(await setVendorArchived(V1, true, ANA, NOW)).toEqual({ ok: false, reason: 'off' })
    expect(await markVendorReviewed(V1, ANA, NOW)).toEqual({ ok: false, reason: 'off' })
    expect(await addUsualVendors(['Vercel'], ANA)).toEqual({ ok: false, reason: 'off' })
    expect(db.writes).toEqual([])
  })
})

describe('the decision log, switched on', () => {
  beforeEach(() => {
    db.tables.ops_decisions = [decision(), decision({ id: 'w', status: 'proposed', level: 2, decided_by: [], decided_on: null, review_on: null })]
    db.settings = { value: JSON.stringify({ limits: {}, agreedLimitCents: 50_000 }) }
  })

  it('reads the agreed spending limit from the budget settings and returns the summary a card reads', async () => {
    const view = await loadDecisions(undefined, NOW)
    expect(view).toMatchObject({ storage: 'on', agreedLimitCents: 50_000, limitKnown: true, waiting: 1, waitingLevel2Plus: 1, upForReview: 1 })
    expect(await loadDecisionsSummary(NOW)).toEqual({ waiting: 1, waitingLevel2Plus: 1, decided30d: 1, upForReview: 1, available: true, href: '/admin/decisions' })
  })

  it('says the limit is not known, rather than not agreed, when the budget settings cannot be read', async () => {
    db.settingsError = true
    expect(await loadDecisions(undefined, NOW)).toMatchObject({ storage: 'on', agreedLimitCents: null, limitKnown: false })
  })

  it('says not available when the table is there and cannot be read', async () => {
    db.tables.ops_decisions = { message: 'permission denied' }
    expect((await loadDecisions(undefined, NOW)).storage).toBe('error')
    expect((await loadDecisionsSummary(NOW)).available).toBe(false)
  })

  it('reverses by adding the reversal beside the original, and never touches what was decided', async () => {
    const result = await reverseDecision({ id: D1, reversedOn: '2026-12-14', note: 'The camera was not needed.' }, BEN, NOW)
    expect(result.ok).toBe(true)
    const write = db.writes.at(-1)!
    expect(write.op).toBe('update')
    expect(Object.keys(write.payload as Row).sort()).toEqual(['reversal_note', 'reversed_by', 'reversed_on', 'status', 'updated_at', 'updated_by'])
    expect(write.payload).toMatchObject({ status: 'reversed', reversed_on: '2026-12-14', reversed_by: BEN })
    expect(db.writes.some((w) => w.op === 'delete')).toBe(false)
  })

  it('will not reverse something still waiting, and will not change a reversed decision', async () => {
    expect(await reverseDecision({ id: 'w', reversedOn: '2026-12-14', note: 'no' }, ANA, NOW)).toEqual({ ok: false, reason: 'locked' })
    db.tables.ops_decisions = [decision({ status: 'reversed', reversed_on: '2026-12-12' })]
    const edit = decisionFormSchema.parse({ id: D1, title: 'x', decision: 'y', why: '', level: 1, area: 'money', status: 'proposed', decidedBy: [], decidedOn: '', amountCents: null, reviewOn: '', links: [] })
    expect(await saveDecision(edit, ANA, NOW)).toEqual({ ok: false, reason: 'locked' })
    expect(db.writes).toEqual([])
  })
})

describe('who can sign a decision (SEC-069)', () => {
  const STRANGER = '66666666-6666-4666-8666-666666666666'
  const made = (over: Row = {}) =>
    decisionFormSchema.parse({ id: null, title: 'x', decision: 'y', why: '', level: 1, area: 'money', status: 'decided', decidedBy: [ANA], decidedOn: '2026-12-14', amountCents: null, reviewOn: '', links: [], ...over })

  beforeEach(() => {
    db.tables.ops_decisions = [decision({ decided_by: [GONE] })]
  })

  it('logs a decision signed by people on the Team', async () => {
    expect((await saveDecision(made({ decidedBy: [ANA, BEN] }), ANA, NOW)).ok).toBe(true)
  })

  it('refuses a signer who is not on the Team, and writes nothing', async () => {
    expect(await saveDecision(made({ decidedBy: [ANA, STRANGER] }), ANA, NOW)).toEqual({ ok: false, reason: 'signer' })
    expect(await saveDecision(made({ decidedBy: [GONE] }), ANA, NOW)).toEqual({ ok: false, reason: 'signer' })
    expect(db.writes).toEqual([])
  })

  it('keeps a past signer who has left on an edit of their own decision, but adds no stranger', async () => {
    expect((await saveDecision(made({ id: D1, decidedBy: [GONE, ANA] }), ANA, NOW)).ok).toBe(true)
    expect(await saveDecision(made({ id: D1, decidedBy: [GONE, STRANGER] }), ANA, NOW)).toEqual({ ok: false, reason: 'signer' })
  })

  it('a second reversal racing the first reports locked, not a reversal', async () => {
    db.tables.ops_decisions = [decision()]
    // The read sees 'decided', but by write time the row was reversed: the status filter matches nothing.
    const read = db.tables.ops_decisions as Row[]
    let first = true
    Object.defineProperty(read[0], 'status', {
      get: () => {
        if (first) {
          first = false
          return 'decided'
        }
        return 'reversed'
      },
      configurable: true,
    })
    expect(await reverseDecision({ id: D1, reversedOn: '2026-12-14', note: 'no' }, BEN, NOW)).toEqual({ ok: false, reason: 'locked' })
  })
})

describe('the vendor register, switched on', () => {
  beforeEach(() => {
    db.tables.ops_vendors = [vendor(), vendor({ id: 'v2', name: 'Stripe', owner_profile_id: null, access: [], renews_on: null, monthly_cost_cents: null })]
  })

  it('finds the person who left the Team and still has access, and names them', async () => {
    const view = await loadVendors(NOW)
    expect(view.storage).toBe('on')
    expect(view.rows.find((r) => r.name === 'Vercel')!.formerIds).toEqual([GONE])
    expect(view.names[GONE]).toBe('Gil')
    expect(view.formerAccess).toBe(1)
  })

  it('does not call anyone a former teammate when the Team cannot be read', async () => {
    db.tables.team_members = { message: 'down' }
    const view = await loadVendors(NOW)
    expect(view.formerAccess).toBeNull()
    expect(view.rows.every((r) => r.formerIds.length === 0)).toBe(true)
  })

  it('returns the summary a card reads', async () => {
    expect(await loadVendorsSummary(NOW)).toEqual({ active: 2, renewals30d: 1, singleAccess: 1, staleReview: 2, monthlyCostCents: 2000, available: true, href: '/admin/vendors' })
  })

  it('adds only the usual vendors that are not there yet, with no owner, access or cost', async () => {
    const result = await addUsualVendors(['Vercel', 'Stripe', 'Zoom', 'Not a vendor'], ANA)
    expect(result).toEqual({ ok: true, changed: { added: ['Zoom'], skipped: ['Vercel', 'Stripe'] } })
    const rows = db.writes.at(-1)!.payload as Row[]
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ name: 'Zoom', category: USUAL_VENDORS.find((u) => u.name === 'Zoom')!.category, status: 'active' })
    expect(rows[0]).not.toHaveProperty('access')
    expect(rows[0]).not.toHaveProperty('monthly_cost_cents')
  })

  it('archives and restores without deleting, and marks a review with today in the home time zone', async () => {
    expect(await setVendorArchived(V1, true, ANA, NOW)).toEqual({ ok: true, changed: { id: V1, name: 'Vercel', archived: true } })
    expect(db.writes.at(-1)!.payload).toMatchObject({ archived_by: ANA })
    expect(await setVendorArchived(V1, false, ANA, NOW)).toMatchObject({ ok: true })
    expect(db.writes.at(-1)!.payload).toMatchObject({ archived_at: null, archived_by: null })
    expect(await markVendorReviewed(V1, ANA, NOW)).toEqual({ ok: true, changed: { id: V1, name: 'Vercel', reviewedOn: '2026-12-14' } })
    expect(db.writes.every((w) => w.op === 'update')).toBe(true)
  })

  it('says the name is taken when the register already holds it', async () => {
    db.insertError = { message: 'duplicate key value violates unique constraint', code: '23505' }
    const input = vendorFormSchema.parse({ id: null, name: 'Vercel', purpose: '', category: 'hosting', ownerId: '', access: [], loginMethod: '', monthlyCostCents: null, billingDay: null, renewsOn: '', plan: '', accountRef: '', status: 'active', notes: '', dashboardUrl: '', lastReviewedOn: '' })
    expect(await saveVendor(input, ANA, NOW)).toEqual({ ok: false, reason: 'taken' })
  })
})
