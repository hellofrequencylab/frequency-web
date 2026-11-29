// FH-046T: the staff side of a Trail gift ask against a fake service-role client. An ask is written
// shut, opens only when a staff member approves it, records that member, and can be withdrawn.
import { beforeEach, describe, expect, it, vi } from 'vitest'

type Row = Record<string, unknown>
let tables: Record<string, Row[]> = {}
let failAudit = false

function builder(table: string) {
  let filter = (r: Row) => !!r
  let patch: Row | null = null
  let inserted: Row | null = null
  let insertError: { code: string } | null = null
  const rows = () => (tables[table] ?? []).filter(filter)
  const run = () => {
    if (insertError) return { data: null, error: insertError }
    if (inserted) return { data: [{ ...inserted }], error: null }
    const hit = rows()
    if (patch) for (const r of hit) Object.assign(r, patch)
    return { data: hit.map((r) => ({ ...r })), error: null }
  }
  const q: Record<string, unknown> = {}
  Object.assign(q, {
    select: () => q,
    order: () => q,
    limit: () => q,
    eq: (col: string, val: unknown) => { const prev = filter; filter = (r) => prev(r) && r[col] === val; return q },
    is: (col: string, val: unknown) => { const prev = filter; filter = (r) => prev(r) && (r[col] ?? null) === val; return q },
    in: (col: string, vals: unknown[]) => { const prev = filter; filter = (r) => prev(r) && vals.includes(r[col]); return q },
    update: (p: Row) => { patch = p; return q },
    insert: (row: Row) => {
      const list = (tables[table] ??= [])
      if (table === 'hunt_audit' && failAudit) insertError = { code: 'XX000' }
      else if (table === 'hunt_donation_asks' && list.some((r) => r.hunt_id === row.hunt_id)) insertError = { code: '23505' }
      else { inserted = { id: `00000000-0000-4000-8000-00000000000${list.length + 1}`, approved_at: null, approved_by: null, ...row }; list.push(inserted) }
      return q
    },
    maybeSingle: async () => { const out = run(); return { data: Array.isArray(out.data) ? out.data[0] ?? null : null, error: out.error } },
    then: (res: (v: unknown) => unknown) => res(run()),
  })
  return q
}

vi.mock('./commerce-store', () => ({ db: () => ({ from: (t: string) => builder(t) }) }))
vi.mock('@/lib/spaces/store', () => ({ getSpaceBySlug: async (slug: string) => (slug === 'soul-scape' ? { id: 'space-1' } : null) }))

import { approveGiftAsk, giftAskState, listGiftAsks, proposeGiftAsk, withdrawGiftAsk } from './gift-admin'

const HUNT = '11111111-1111-4111-8111-111111111111'
const ASK = '00000000-0000-4000-8000-000000000001'
const ask = () => tables.hunt_donation_asks[0]
const audits = () => (tables.hunt_audit ?? []).map((r) => r.action)

beforeEach(() => {
  failAudit = false
  tables = { hunts: [{ id: HUNT, title: 'North County Trail' }], spaces: [{ id: 'space-1', name: 'Soul Scape', brand_name: null }], hunt_donation_asks: [], hunt_audit: [] }
})

describe('proposing a gift ask', () => {
  it('writes the ask shut and unapproved, and audits it', async () => {
    expect(await proposeGiftAsk('staff-1', { huntId: HUNT, beneficiarySlug: ' Soul-Scape ', headline: ' Warm coats ' })).toEqual({ ok: true })
    expect(ask()).toMatchObject({ hunt_id: HUNT, beneficiary_space_id: 'space-1', enabled: false, approved_at: null, approved_by: null, headline: 'Warm coats' })
    expect(giftAskState(ask() as never)).toBe('proposed')
    expect(audits()).toEqual(['gift_ask_proposed'])
  })

  it('refuses an unknown Trail, an unknown Space, a long headline and a second ask for one Trail', async () => {
    expect(await proposeGiftAsk('staff-1', { huntId: 'nope', beneficiarySlug: 'soul-scape', headline: '' })).toEqual({ ok: false, reason: 'no_hunt' })
    expect(await proposeGiftAsk('staff-1', { huntId: '22222222-2222-4222-8222-222222222222', beneficiarySlug: 'soul-scape', headline: '' })).toEqual({ ok: false, reason: 'no_hunt' })
    expect(await proposeGiftAsk('staff-1', { huntId: HUNT, beneficiarySlug: 'ghost', headline: '' })).toEqual({ ok: false, reason: 'no_space' })
    expect(await proposeGiftAsk('staff-1', { huntId: HUNT, beneficiarySlug: 'soul-scape', headline: 'x'.repeat(121) })).toEqual({ ok: false, reason: 'headline_too_long' })
    expect(tables.hunt_donation_asks).toHaveLength(0)
    await proposeGiftAsk('staff-1', { huntId: HUNT, beneficiarySlug: 'soul-scape', headline: '' })
    expect(await proposeGiftAsk('staff-2', { huntId: HUNT, beneficiarySlug: 'soul-scape', headline: '' })).toEqual({ ok: false, reason: 'already_has_ask' })
    expect(tables.hunt_donation_asks).toHaveLength(1)
  })
})

describe('approving and withdrawing', () => {
  beforeEach(async () => { await proposeGiftAsk('staff-1', { huntId: HUNT, beneficiarySlug: 'soul-scape', headline: '' }) })

  it('records the approving staff member and opens the ask', async () => {
    expect(await approveGiftAsk('staff-2', ASK, '2026-11-29T18:00:00Z')).toEqual({ ok: true })
    expect(ask()).toMatchObject({ enabled: true, approved_by: 'staff-2', approved_at: '2026-11-29T18:00:00Z' })
    expect(audits()).toEqual(['gift_ask_proposed', 'gift_ask_approved'])
  })

  it('keeps the first approver when it is approved again', async () => {
    await approveGiftAsk('staff-2', ASK, '2026-11-29T18:00:00Z')
    expect(await approveGiftAsk('staff-3', ASK, '2026-11-30T09:00:00Z')).toEqual({ ok: false, reason: 'not_proposed' })
    expect(ask()).toMatchObject({ approved_by: 'staff-2', approved_at: '2026-11-29T18:00:00Z' })
  })

  it('withdraws an open ask, keeps the approval record, and will not reopen it by approving', async () => {
    await approveGiftAsk('staff-2', ASK, '2026-11-29T18:00:00Z')
    expect(await withdrawGiftAsk('staff-3', ASK)).toEqual({ ok: true })
    expect(ask()).toMatchObject({ enabled: false, approved_by: 'staff-2' })
    expect(giftAskState(ask() as never)).toBe('withdrawn')
    expect(await approveGiftAsk('staff-3', ASK)).toEqual({ ok: false, reason: 'not_proposed' })
    expect(await withdrawGiftAsk('staff-3', ASK)).toEqual({ ok: false, reason: 'not_open' })
  })

  it('refuses an ask that is not there, and will not withdraw one that was never approved', async () => {
    expect(await approveGiftAsk('staff-2', '99999999-9999-4999-8999-999999999999')).toEqual({ ok: false, reason: 'not_found' })
    expect(await approveGiftAsk('staff-2', 'not-an-id')).toEqual({ ok: false, reason: 'not_found' })
    expect(await withdrawGiftAsk('staff-2', ASK)).toEqual({ ok: false, reason: 'not_open' })
    expect(ask()).toMatchObject({ enabled: false, approved_by: null })
  })

  it('reports a failure when the audit row cannot be written', async () => {
    failAudit = true
    expect(await approveGiftAsk('staff-2', ASK)).toEqual({ ok: false, reason: 'failed' })
  })

  it('lists asks with the Trail and the Space named', async () => {
    await approveGiftAsk('staff-2', ASK, '2026-11-29T18:00:00Z')
    expect(await listGiftAsks()).toEqual([{ id: ASK, huntId: HUNT, huntTitle: 'North County Trail', beneficiaryName: 'Soul Scape', headline: null, state: 'open', approvedAt: '2026-11-29T18:00:00Z' }])
  })
})
