import { db } from './commerce-store'

/**
 * The staff side of a Trail's sponsor milestone (FH-047T, part 2). Until now an agreement could only
 * be written by hand, and nothing sent the sponsor an invoice.
 *
 * Owner ruling 2026-11-30 (D8, "Frequency invoices, pays the cause"): Frequency sends the sponsor a
 * Stripe invoice for the frozen amount, and passes the money to the verified beneficiary after it
 * settles. Legal and finance sign-off (FH-045S) is still owed, so this whole screen stays dark behind
 * HUNTS_SPONSORS_ENABLED until it is given.
 *
 * Rules, each pinned by sponsor-admin.test.ts:
 * - Only the caller the action layer already established as platform staff reaches this module. It
 *   takes that staff member's profile id and writes it as `approved_by`. Nobody approves for another.
 * - Proposing writes a `draft`. A draft freezes nothing and invoices nothing (lib/hunts/sponsor-settlement.ts).
 * - Approving moves `draft` to `active` once, so a repeat changes nothing and keeps the first approver.
 * - Voiding stops a draft or an active agreement, but never one whose invoice already went out: the
 *   invoice is the record by then, and it is voided in Stripe, not here.
 * - Issuing sends one invoice per settlement. It carries `hunt_sponsor_settlement_id`, the key the
 *   payment sync matches (`huntsAfterInvoicePaid`). Every provider call carries an idempotency key named
 *   for the settlement, so a retry returns the same customer and invoice. The settlement keeps the
 *   invoice id, and a settlement that already has one is refused.
 * - Every change is written to hunt_audit. A failed audit is reported, never hidden.
 *
 * Paying the cause after the invoice settles is not in this file: it needs the beneficiary FH-045S
 * verifies.
 */

type AgreementRow = {
  id: string; hunt_id: string; sponsor_label: string; threshold: number; cap_cents: number | string
  pledge_numerator: number | string; pledge_denominator: number | string
  status: 'draft' | 'active' | 'void'; approved_at: string | null; approved_by: string | null
}
type SnapshotRow = { id: string; agreement_id: string; owed_cents: number | string; frozen_at: string }
type SettlementRow = { id: string; snapshot_id: string; amount_cents: number | string; status: 'invoiced' | 'paid' | 'void'; invoice_ref: string | null }

export type SponsorAgreementItem = Readonly<{
  id: string
  huntId: string
  huntTitle: string
  sponsorLabel: string
  threshold: number
  capCents: number
  pledgeCentsPerPerson: number
  status: 'draft' | 'active' | 'void'
  approvedAt: string | null
  /** The frozen amount and its settlement, once the threshold froze. */
  settlement: { id: string; amountCents: number; status: 'invoiced' | 'paid' | 'void'; invoiceRef: string | null } | null
}>

export type SponsorAdminRefusal =
  | 'no_hunt' | 'already_has_agreement' | 'label_needed' | 'bad_threshold' | 'bad_cap' | 'bad_pledge'
  | 'not_found' | 'not_draft' | 'already_invoiced' | 'not_active' | 'bad_email' | 'not_owed' | 'billing_off' | 'failed'
export type SponsorAdminResult = { ok: true } | { ok: false; reason: SponsorAdminRefusal }

export const SPONSOR_ADMIN_MESSAGE: Record<SponsorAdminRefusal, string> = {
  no_hunt: 'No Trail has that id.',
  already_has_agreement: 'That Trail already has a sponsor agreement.',
  label_needed: 'Name the sponsor, up to 120 characters.',
  bad_threshold: 'The threshold is a whole number of finishers, 1 or more.',
  bad_cap: 'The cap is a dollar amount above zero.',
  bad_pledge: 'The pledge is a number of cents per finisher, 1 or more.',
  not_found: 'That sponsor agreement is no longer there.',
  not_draft: 'That agreement was already decided.',
  already_invoiced: 'That invoice already went out. Void it in Stripe instead.',
  not_active: 'That agreement is not approved.',
  bad_email: 'Enter the email address the invoice goes to.',
  not_owed: 'Nothing is owed on that agreement yet.',
  billing_off: 'Stripe is not set up here, so no invoice can be sent.',
  failed: 'That could not be saved. Try again.',
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
/** A plain address check with no backtracking: one @, a dotted domain, no spaces or angle brackets. */
function looksLikeEmail(value: string): boolean {
  if (value.length > 254 || /[\s<>]/.test(value)) return false
  const parts = value.split('@')
  if (parts.length !== 2 || !parts[0]) return false
  const labels = parts[1].split('.')
  return labels.length >= 2 && labels.every((l) => l.length > 0)
}
const COLS = 'id, hunt_id, sponsor_label, threshold, cap_cents, pledge_numerator, pledge_denominator, status, approved_at, approved_by'
const MAX_CAP_CENTS = 100_000_000 // $1,000,000: a typo guard, not a policy.
const DAYS_UNTIL_DUE = 30

async function audit(huntId: string, actorId: string, action: string, targetId: string, after: Record<string, unknown>): Promise<boolean> {
  const { error } = await db().from('hunt_audit').insert({ hunt_id: huntId, actor_profile_id: actorId, action, target_kind: 'sponsor_agreement', target_id: targetId, after_state: after })
  return !error
}

const cents = (v: number | string) => Number(v)

/** Every sponsor agreement, newest first, with its Trail's address and, once frozen, its settlement. */
export async function listSponsorAgreements(): Promise<SponsorAgreementItem[]> {
  const { data, error } = await db().from('hunt_sponsor_agreements').select(COLS).order('created_at', { ascending: false }).limit(200)
  if (error) throw new Error(`sponsor agreements unreadable: ${error.message}`)
  const rows = (data ?? []) as AgreementRow[]
  if (rows.length === 0) return []
  const [hunts, snapshots] = await Promise.all([
    db().from('hunts').select('id, slug').in('id', [...new Set(rows.map((r) => r.hunt_id))]),
    db().from('hunt_sponsor_snapshots').select('id, agreement_id, owed_cents, frozen_at').in('agreement_id', rows.map((r) => r.id)),
  ])
  if (hunts.error || snapshots.error) throw new Error('sponsor agreements unreadable')
  const snaps = (snapshots.data ?? []) as SnapshotRow[]
  const settlements = snaps.length > 0
    ? await db().from('hunt_sponsor_settlements').select('id, snapshot_id, amount_cents, status, invoice_ref').in('snapshot_id', snaps.map((s) => s.id))
    : { data: [], error: null }
  if (settlements.error) throw new Error('sponsor settlements unreadable')
  const slug = new Map(((hunts.data ?? []) as { id: string; slug: string | null }[]).map((h) => [h.id, (h.slug ?? '').trim()]))
  const snapOf = new Map(snaps.map((s) => [s.agreement_id, s]))
  const settlementOf = new Map(((settlements.data ?? []) as SettlementRow[]).map((s) => [s.snapshot_id, s]))
  return rows.map((r) => {
    const snap = snapOf.get(r.id)
    const s = snap ? settlementOf.get(snap.id) : undefined
    return {
      id: r.id,
      huntId: r.hunt_id,
      huntTitle: slug.get(r.hunt_id) || 'Untitled Trail',
      sponsorLabel: r.sponsor_label,
      threshold: r.threshold,
      capCents: cents(r.cap_cents),
      pledgeCentsPerPerson: Math.floor(cents(r.pledge_numerator) / Math.max(1, cents(r.pledge_denominator))),
      status: r.status,
      approvedAt: r.approved_at,
      settlement: s ? { id: s.id, amountCents: cents(s.amount_cents), status: s.status, invoiceRef: s.invoice_ref } : null,
    }
  })
}

/** Read a whole number from a form field, or null. */
function whole(value: string): number | null {
  const t = value.trim()
  return /^\d+$/.test(t) ? Number(t) : null
}

/** Dollars from a form field ("2500" or "2,500.50") to whole cents, or null. */
function dollarsToCents(value: string): number | null {
  const t = value.trim().replace(/[$,]/g, '')
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null
  const [d, c = ''] = t.split('.')
  return Number(d) * 100 + Number(c.padEnd(2, '0'))
}

/** Propose an agreement for a Trail. Written as a draft with no approver. */
export async function proposeSponsorAgreement(
  staffId: string,
  input: { huntId: string; sponsorLabel: string; threshold: string; capDollars: string; pledgeCents: string },
): Promise<SponsorAdminResult> {
  const label = input.sponsorLabel.trim()
  if (label.length < 1 || label.length > 120) return { ok: false, reason: 'label_needed' }
  const threshold = whole(input.threshold)
  if (threshold === null || threshold < 1 || threshold > 1_000_000) return { ok: false, reason: 'bad_threshold' }
  const cap = dollarsToCents(input.capDollars)
  if (cap === null || cap < 1 || cap > MAX_CAP_CENTS) return { ok: false, reason: 'bad_cap' }
  const pledge = whole(input.pledgeCents)
  if (pledge === null || pledge < 1 || pledge > cap) return { ok: false, reason: 'bad_pledge' }
  if (!UUID.test(input.huntId.trim())) return { ok: false, reason: 'no_hunt' }
  const huntId = input.huntId.trim().toLowerCase()
  const { data: hunt } = await db().from('hunts').select('id').eq('id', huntId).maybeSingle()
  if (!hunt) return { ok: false, reason: 'no_hunt' }
  const { data, error } = await db()
    .from('hunt_sponsor_agreements')
    .insert({ hunt_id: huntId, sponsor_label: label, threshold, cap_cents: cap, pledge_numerator: pledge, pledge_denominator: 1, status: 'draft' })
    .select('id')
    .maybeSingle()
  if (error || !data) return { ok: false, reason: error?.code === '23505' ? 'already_has_agreement' : 'failed' }
  const id = (data as { id: string }).id
  return (await audit(huntId, staffId, 'sponsor_agreement_proposed', id, { threshold, cap_cents: cap, pledge_cents: pledge })) ? { ok: true } : { ok: false, reason: 'failed' }
}

async function agreement(id: string): Promise<AgreementRow | null> {
  if (!UUID.test(id)) return null
  const { data } = await db().from('hunt_sponsor_agreements').select(COLS).eq('id', id).maybeSingle()
  return data as AgreementRow | null
}

/** Record the approver and make the agreement active. Only a draft can be approved, once. */
export async function approveSponsorAgreement(staffId: string, id: string, now: string = new Date().toISOString()): Promise<SponsorAdminResult> {
  const row = await agreement(id)
  if (!row) return { ok: false, reason: 'not_found' }
  if (row.status !== 'draft') return { ok: false, reason: 'not_draft' }
  // The status guard makes two staff approving at once a single write: the second matches no row.
  const { data, error } = await db()
    .from('hunt_sponsor_agreements')
    .update({ status: 'active', approved_at: now, approved_by: staffId })
    .eq('id', row.id)
    .eq('status', 'draft')
    .select('id')
  if (error) return { ok: false, reason: 'failed' }
  if (((data ?? []) as unknown[]).length === 0) return { ok: false, reason: 'not_draft' }
  return (await audit(row.hunt_id, staffId, 'sponsor_agreement_approved', row.id, { approved_at: now })) ? { ok: true } : { ok: false, reason: 'failed' }
}

/** The settlement for an agreement, if its threshold froze. */
async function settlementOfAgreement(agreementId: string): Promise<SettlementRow | null> {
  const { data: snap, error } = await db().from('hunt_sponsor_snapshots').select('id').eq('agreement_id', agreementId).maybeSingle()
  if (error) throw new Error(error.message)
  if (!snap) return null
  const { data, error: sError } = await db().from('hunt_sponsor_settlements').select('id, snapshot_id, amount_cents, status, invoice_ref').eq('snapshot_id', (snap as { id: string }).id).maybeSingle()
  if (sError) throw new Error(sError.message)
  return data as SettlementRow | null
}

/** Stop an agreement before any invoice goes out. A frozen snapshot stays as the record. */
export async function voidSponsorAgreement(staffId: string, id: string): Promise<SponsorAdminResult> {
  const row = await agreement(id)
  if (!row) return { ok: false, reason: 'not_found' }
  if (row.status === 'void') return { ok: false, reason: 'not_draft' }
  const settlement = await settlementOfAgreement(row.id).catch(() => undefined)
  if (settlement === undefined) return { ok: false, reason: 'failed' }
  if (settlement?.invoice_ref) return { ok: false, reason: 'already_invoiced' }
  const { error } = await db().from('hunt_sponsor_agreements').update({ status: 'void' }).eq('id', row.id).eq('status', row.status)
  if (error) return { ok: false, reason: 'failed' }
  return (await audit(row.hunt_id, staffId, 'sponsor_agreement_voided', row.id, { status: 'void', was: row.status })) ? { ok: true } : { ok: false, reason: 'failed' }
}

/** The few Stripe calls issuing makes. The live client is passed in, so a test passes a fake. */
type InvoiceProvider = {
  customers: { create: (p: Record<string, unknown>, o: { idempotencyKey: string }) => Promise<{ id: string }> }
  invoices: {
    create: (p: Record<string, unknown>, o: { idempotencyKey: string }) => Promise<{ id: string }>
    finalizeInvoice: (id: string, p: Record<string, unknown>, o: { idempotencyKey: string }) => Promise<{ id: string }>
    sendInvoice: (id: string, p: Record<string, unknown>, o: { idempotencyKey: string }) => Promise<{ id: string }>
  }
  invoiceItems: { create: (p: Record<string, unknown>, o: { idempotencyKey: string }) => Promise<{ id: string }> }
}

/**
 * Send the sponsor the invoice for an agreement's frozen amount. Only an active, approved agreement
 * whose settlement is still `invoiced` and has no invoice yet. The settlement keeps the invoice id, which
 * is also what the payment sync accepts when the invoice is paid.
 */
export async function issueSponsorInvoice(
  provider: InvoiceProvider | null,
  staffId: string,
  input: { agreementId: string; billingEmail: string },
): Promise<SponsorAdminResult> {
  if (!provider) return { ok: false, reason: 'billing_off' }
  const email = input.billingEmail.trim()
  if (!looksLikeEmail(email)) return { ok: false, reason: 'bad_email' }
  const row = await agreement(input.agreementId)
  if (!row) return { ok: false, reason: 'not_found' }
  if (row.status !== 'active' || !row.approved_at || !row.approved_by) return { ok: false, reason: 'not_active' }
  const settlement = await settlementOfAgreement(row.id).catch(() => undefined)
  if (settlement === undefined) return { ok: false, reason: 'failed' }
  if (!settlement || settlement.status !== 'invoiced' || cents(settlement.amount_cents) <= 0) return { ok: false, reason: 'not_owed' }
  if (settlement.invoice_ref) return { ok: false, reason: 'already_invoiced' }

  const key = (step: string) => `hunt-sponsor-${step}:${settlement.id}`
  const metadata = { hunt_sponsor_settlement_id: settlement.id, hunt_id: row.hunt_id }
  let invoiceId: string
  try {
    const customer = await provider.customers.create({ email, name: row.sponsor_label, metadata }, { idempotencyKey: key('customer') })
    const invoice = await provider.invoices.create({
      customer: customer.id,
      currency: 'usd',
      collection_method: 'send_invoice',
      days_until_due: DAYS_UNTIL_DUE,
      auto_advance: false,
      description: `Sponsor milestone for a Frequency Trail, paid to the cause the Trail supports.`,
      metadata,
    }, { idempotencyKey: key('invoice') })
    await provider.invoiceItems.create({
      customer: customer.id,
      invoice: invoice.id,
      currency: 'usd',
      amount: cents(settlement.amount_cents),
      description: `${row.sponsor_label}: sponsor milestone`,
      metadata,
    }, { idempotencyKey: key('item') })
    await provider.invoices.finalizeInvoice(invoice.id, {}, { idempotencyKey: key('finalize') })
    await provider.invoices.sendInvoice(invoice.id, {}, { idempotencyKey: key('send') })
    invoiceId = invoice.id
  } catch (err) {
    console.error('[hunt-sponsor] invoice not issued', settlement.id, err instanceof Error ? err.message : String(err))
    return { ok: false, reason: 'failed' }
  }

  const { data, error } = await db().from('hunt_sponsor_settlements').update({ invoice_ref: invoiceId })
    .eq('id', settlement.id).eq('status', 'invoiced').is('invoice_ref', null).select('id')
  if (error || ((data ?? []) as unknown[]).length === 0) {
    // The invoice is out; a retry replays the same provider calls and tries this write again.
    console.error('[hunt-sponsor] invoice sent, settlement not updated', settlement.id, invoiceId)
    return { ok: false, reason: 'failed' }
  }
  return (await audit(row.hunt_id, staffId, 'sponsor_invoice_sent', row.id, { settlement_id: settlement.id, invoice_ref: invoiceId, amount_cents: cents(settlement.amount_cents) }))
    ? { ok: true }
    : { ok: false, reason: 'failed' }
}
