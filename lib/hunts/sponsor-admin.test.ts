// FH-047T: the staff side of a Trail sponsor agreement against a fake service-role client and a fake
// provider. Owner ruling 2026-11-30: Frequency sends the sponsor the invoice and pays the cause after it
// settles. An agreement is written as a draft, counts only once a staff member approves it, and its
// invoice goes out once, carrying the settlement id the payment sync matches.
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
      else if (table === 'hunt_sponsor_agreements' && list.some((r) => r.hunt_id === row.hunt_id)) insertError = { code: '23505' }
      else { inserted = { id: `00000000-0000-4000-8000-00000000000${list.length + 1}`, approved_at: null, approved_by: null, ...row }; list.push(inserted) }
      return q
    },
    maybeSingle: async () => { const out = run(); return { data: Array.isArray(out.data) ? out.data[0] ?? null : null, error: out.error } },
    then: (res: (v: unknown) => unknown) => res(run()),
  })
  return q
}

vi.mock('./commerce-store', () => ({ db: () => ({ from: (t: string) => builder(t) }) }))

import { approveSponsorAgreement, issueSponsorInvoice, listSponsorAgreements, proposeSponsorAgreement, voidSponsorAgreement } from './sponsor-admin'

const HUNT = '11111111-1111-4111-8111-111111111111'
const AGREEMENT = '00000000-0000-4000-8000-000000000001'
const audits = () => (tables.hunt_audit ?? []).map((a) => a.action)
const proposal = (over: Partial<Parameters<typeof proposeSponsorAgreement>[1]> = {}) =>
  ({ huntId: HUNT, sponsorLabel: 'Harbor Bank', threshold: '50', capDollars: '2,500', pledgeCents: '500', ...over })

function provider() {
  const calls: { step: string; params: Row; key: string }[] = []
  const call = (step: string, id: string) => vi.fn(async (...args: unknown[]) => {
    const params = (typeof args[0] === 'string' ? args[1] : args[0]) as Row
    const opts = args[args.length - 1] as { idempotencyKey: string }
    calls.push({ step, params, key: opts.idempotencyKey })
    return { id }
  })
  return {
    calls,
    client: {
      customers: { create: call('customer', 'cus_1') },
      invoices: { create: call('invoice', 'in_1'), finalizeInvoice: call('finalize', 'in_1'), sendInvoice: call('send', 'in_1') },
      invoiceItems: { create: call('item', 'ii_1') },
    },
  }
}

/** An approved agreement whose threshold froze at $1,200 owed. */
function frozen(settlement: Row = {}) {
  tables.hunt_sponsor_agreements = [{ id: AGREEMENT, hunt_id: HUNT, sponsor_label: 'Harbor Bank', threshold: 50, cap_cents: 250000, pledge_numerator: 500, pledge_denominator: 1, status: 'active', approved_at: '2026-11-30T17:00:00Z', approved_by: 'staff-1', created_at: '2026-11-30T16:00:00Z' }]
  tables.hunt_sponsor_snapshots = [{ id: 'snap-1', agreement_id: AGREEMENT, owed_cents: 120000, frozen_at: '2026-12-10T00:00:00Z' }]
  tables.hunt_sponsor_settlements = [{ id: 'set-1', snapshot_id: 'snap-1', amount_cents: 120000, status: 'invoiced', invoice_ref: null, ...settlement }]
}

beforeEach(() => {
  tables = { hunts: [{ id: HUNT, slug: 'north-county' }], hunt_audit: [] }
  failAudit = false
})

describe('proposing and approving a sponsor agreement', () => {
  it('writes a draft with the pledge in whole cents and no approver', async () => {
    expect(await proposeSponsorAgreement('staff-1', proposal())).toEqual({ ok: true })
    expect(tables.hunt_sponsor_agreements[0]).toMatchObject({ hunt_id: HUNT, sponsor_label: 'Harbor Bank', threshold: 50, cap_cents: 250000, pledge_numerator: 500, pledge_denominator: 1, status: 'draft', approved_by: null })
    expect(audits()).toEqual(['sponsor_agreement_proposed'])
  })

  it.each([
    [{ sponsorLabel: ' ' }, 'label_needed'],
    [{ threshold: '0' }, 'bad_threshold'],
    [{ threshold: '2.5' }, 'bad_threshold'],
    [{ capDollars: '0' }, 'bad_cap'],
    [{ capDollars: 'lots' }, 'bad_cap'],
    [{ pledgeCents: '0' }, 'bad_pledge'],
    [{ pledgeCents: '300000' }, 'bad_pledge'],
    [{ huntId: 'not-a-trail' }, 'no_hunt'],
    [{ huntId: '22222222-2222-4222-8222-222222222222' }, 'no_hunt'],
  ])('refuses %o as %s and writes nothing', async (over, reason) => {
    expect(await proposeSponsorAgreement('staff-1', proposal(over))).toEqual({ ok: false, reason })
    expect(tables.hunt_sponsor_agreements ?? []).toHaveLength(0)
  })

  it('keeps one agreement per Trail', async () => {
    await proposeSponsorAgreement('staff-1', proposal())
    expect(await proposeSponsorAgreement('staff-1', proposal())).toEqual({ ok: false, reason: 'already_has_agreement' })
  })

  it('approves a draft once, recording the signed-in staff member', async () => {
    await proposeSponsorAgreement('staff-1', proposal())
    expect(await approveSponsorAgreement('staff-2', AGREEMENT, '2026-11-30T18:00:00Z')).toEqual({ ok: true })
    expect(tables.hunt_sponsor_agreements[0]).toMatchObject({ status: 'active', approved_by: 'staff-2', approved_at: '2026-11-30T18:00:00Z' })
    expect(await approveSponsorAgreement('staff-3', AGREEMENT)).toEqual({ ok: false, reason: 'not_draft' })
    expect(tables.hunt_sponsor_agreements[0].approved_by).toBe('staff-2')
    expect(audits()).toEqual(['sponsor_agreement_proposed', 'sponsor_agreement_approved'])
  })

  it('reports a failed audit instead of hiding it', async () => {
    failAudit = true
    expect(await proposeSponsorAgreement('staff-1', proposal())).toEqual({ ok: false, reason: 'failed' })
  })
})

describe('voiding', () => {
  it('voids a draft or an approved agreement before any invoice', async () => {
    frozen()
    expect(await voidSponsorAgreement('staff-1', AGREEMENT)).toEqual({ ok: true })
    expect(tables.hunt_sponsor_agreements[0].status).toBe('void')
    expect(await voidSponsorAgreement('staff-1', AGREEMENT)).toEqual({ ok: false, reason: 'not_draft' })
  })

  it('never voids an agreement whose invoice went out', async () => {
    frozen({ invoice_ref: 'in_1' })
    expect(await voidSponsorAgreement('staff-1', AGREEMENT)).toEqual({ ok: false, reason: 'already_invoiced' })
    expect(tables.hunt_sponsor_agreements[0].status).toBe('active')
  })
})

describe('sending the invoice', () => {
  it('sends one USD invoice for the frozen amount, carrying the settlement id, and keeps the invoice id', async () => {
    frozen()
    const p = provider()
    expect(await issueSponsorInvoice(p.client, 'staff-1', { agreementId: AGREEMENT, billingEmail: 'ap@harbor.example' })).toEqual({ ok: true })
    expect(p.calls.map((c) => c.step)).toEqual(['customer', 'invoice', 'item', 'finalize', 'send'])
    const invoice = p.calls.find((c) => c.step === 'invoice')!.params
    expect(invoice).toMatchObject({ customer: 'cus_1', currency: 'usd', collection_method: 'send_invoice', metadata: { hunt_sponsor_settlement_id: 'set-1', hunt_id: HUNT } })
    expect(p.calls.find((c) => c.step === 'item')!.params).toMatchObject({ invoice: 'in_1', amount: 120000, currency: 'usd' })
    expect(p.calls.find((c) => c.step === 'customer')!.params).toMatchObject({ email: 'ap@harbor.example', name: 'Harbor Bank' })
    // Every provider call is keyed to the settlement, so a retry returns the same objects.
    expect(p.calls.every((c) => c.key.endsWith(':set-1'))).toBe(true)
    expect(new Set(p.calls.map((c) => c.key)).size).toBe(5)
    expect(tables.hunt_sponsor_settlements[0].invoice_ref).toBe('in_1')
    expect(audits()).toEqual(['sponsor_invoice_sent'])
    // The email goes to the provider only; nothing here stores it.
    expect(JSON.stringify(tables.hunt_audit)).not.toContain('ap@harbor.example')
  })

  it('refuses a second invoice for the same settlement', async () => {
    frozen({ invoice_ref: 'in_1' })
    const p = provider()
    expect(await issueSponsorInvoice(p.client, 'staff-1', { agreementId: AGREEMENT, billingEmail: 'ap@harbor.example' })).toEqual({ ok: false, reason: 'already_invoiced' })
    expect(p.calls).toHaveLength(0)
  })

  it.each([
    ['a draft agreement', () => { frozen(); tables.hunt_sponsor_agreements[0].status = 'draft' }, 'not_active'],
    ['a void agreement', () => { frozen(); tables.hunt_sponsor_agreements[0].status = 'void' }, 'not_active'],
    ['no frozen amount', () => { frozen(); tables.hunt_sponsor_snapshots = [] }, 'not_owed'],
    ['a paid settlement', () => frozen({ status: 'paid' }), 'not_owed'],
  ])('sends nothing for %s', async (_label, setup, reason) => {
    setup()
    const p = provider()
    expect(await issueSponsorInvoice(p.client, 'staff-1', { agreementId: AGREEMENT, billingEmail: 'ap@harbor.example' })).toEqual({ ok: false, reason })
    expect(p.calls).toHaveLength(0)
  })

  it('sends nothing without Stripe or with a bad email', async () => {
    frozen()
    expect(await issueSponsorInvoice(null, 'staff-1', { agreementId: AGREEMENT, billingEmail: 'ap@harbor.example' })).toEqual({ ok: false, reason: 'billing_off' })
    const p = provider()
    expect(await issueSponsorInvoice(p.client, 'staff-1', { agreementId: AGREEMENT, billingEmail: 'not an email' })).toEqual({ ok: false, reason: 'bad_email' })
    expect(p.calls).toHaveLength(0)
  })

  it('keeps the settlement open for a retry when the provider fails', async () => {
    frozen()
    const p = provider()
    p.client.invoices.sendInvoice.mockRejectedValueOnce(new Error('card network down'))
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await issueSponsorInvoice(p.client, 'staff-1', { agreementId: AGREEMENT, billingEmail: 'ap@harbor.example' })).toEqual({ ok: false, reason: 'failed' })
    expect(tables.hunt_sponsor_settlements[0].invoice_ref).toBeNull()
    errors.mockRestore()
  })
})

describe('listing', () => {
  it('shows each agreement with its Trail address, pledge and settlement', async () => {
    frozen({ invoice_ref: 'in_1' })
    expect(await listSponsorAgreements()).toEqual([expect.objectContaining({
      id: AGREEMENT, huntTitle: 'north-county', sponsorLabel: 'Harbor Bank', threshold: 50, capCents: 250000, pledgeCentsPerPerson: 500, status: 'active',
      settlement: { id: 'set-1', amountCents: 120000, status: 'invoiced', invoiceRef: 'in_1' },
    })])
  })
})
