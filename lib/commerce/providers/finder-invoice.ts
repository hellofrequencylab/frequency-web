import 'server-only'
import { createHash } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import type Stripe from 'stripe'
import { createAdminClient } from '@/lib/supabase/admin'
import { stripe } from '@/lib/billing/stripe'
import { envFlag } from '@/lib/env/string'

// THE HEALTH-LINE FINDER'S FEE INVOICE (LIVE-4986). A card (NMI) or Bitcoin (OpenNode) sale pays the
// Space straight into its own account, so Frequency's finder's fee (the order's platform_fee_cents, set
// at checkout by the same rate rules as every sale, ADR-1978) cannot be taken as the money moves. Once a
// month it is billed instead: every paid order from before this month that has not been billed yet is
// claimed into a batch per Space and currency (metadata.fee_batch) and put on ONE Stripe invoice for that batch to the Space's plan customer
// (spaces.stripe_customer_id), sent by email, due in 14 days. Each billed order is then marked
// metadata.fee_invoiced = <invoice id>, so it is never billed twice and a late-settled order rolls into
// the next month's invoice by itself. PayPal carries no fee. An order refunded before billing is never
// billed; one refunded after keeps its fee (the finder's fee is earned on the sale, as on Stripe).
//
// An open invoice past its due date pauses the health-line checkout for that Space
// (healthLineFeesOverdue, read by lib/commerce/checkout.ts) until it is paid.
//
// Rides the half-hourly reconcile pass. Off until HEALTH_LINE_FEE_INVOICES_ENABLED. Server only.

function db(): SupabaseClient {
  return createAdminClient()
}

const FEE_PROVIDERS = ['nmi', 'opennode']
const DUE_DAYS = 14

interface FeeRow {
  id: string
  owner_space_id: string | null
  platform_fee_cents: number
  currency: string
  status?: string
  metadata: Record<string, unknown> | null
}

interface FeeInvoiceRun {
  invoiced: number
  ordersBilled: number
  skippedNoCustomer: number
  failed: number
}

function monthOf(d: Date): string {
  return d.toISOString().slice(0, 7)
}

/** Mark each billed order with its invoice, merged onto the row as it is now, only while still unmarked. */
async function markBilled(ids: string[], invoiceId: string): Promise<number> {
  let marked = 0
  for (const id of ids) {
    const { data, error } = await db().from('commerce_orders').select('metadata').eq('id', id).maybeSingle()
    if (error || !data) continue
    const meta = ((data as { metadata?: Record<string, unknown> | null }).metadata ?? {}) as Record<string, unknown>
    if (meta.fee_invoiced) continue
    const { data: done } = await db()
      .from('commerce_orders')
      .update({ metadata: { ...meta, fee_invoiced: invoiceId } })
      .eq('id', id)
      // Whole-value compare-and-set: the write lands only if nothing else changed the metadata since the read.
      .eq('metadata', JSON.stringify(meta))
      .is('metadata->fee_invoiced', null)
      .select('id')
    if (done?.length) marked++
  }
  return marked
}

/**
 * Claim unbilled orders into one batch (metadata.fee_batch = key), each by whole-value compare-and-set,
 * so the batch's order set is fixed before any invoice exists. A later straggler or a tail past the
 * pass limit gets a batch (and an invoice) of its own; it is never compared with a finished invoice.
 */
async function claimBatch(ids: string[], key: string): Promise<void> {
  for (const id of ids) {
    const { data, error } = await db().from('commerce_orders').select('metadata').eq('id', id).maybeSingle()
    if (error || !data) continue
    const meta = ((data as { metadata?: Record<string, unknown> | null }).metadata ?? {}) as Record<string, unknown>
    if (meta.fee_invoiced || meta.fee_batch) continue
    await db()
      .from('commerce_orders')
      .update({ metadata: { ...meta, fee_batch: key } })
      .eq('id', id)
      .eq('metadata', JSON.stringify(meta))
      .is('metadata->fee_batch', null)
      .is('metadata->fee_invoiced', null)
      .select('id')
  }
}

/** Every order in a batch, billed or not and whatever its status now (the caller drops a sale refunded before billing). */
async function readBatch(key: string): Promise<FeeRow[]> {
  const { data, error } = await db()
    .from('commerce_orders')
    .select('id, owner_space_id, platform_fee_cents, currency, status, metadata')
    .eq('metadata->>fee_batch', key)
  if (error) throw new Error(`[finder-invoice] batch read failed: ${error.message}`)
  return (data ?? []) as FeeRow[]
}

type InvoiceLike = { id?: string; status?: string | null; total?: number; due_date?: number | null; metadata?: Record<string, string> | null }

/** Walk every page of a customer's invoices until `hit` matches one. Per-batch invoices can pass one page. */
async function findInvoice(customer: string, status: 'open' | undefined, hit: (i: InvoiceLike) => boolean): Promise<InvoiceLike | null> {
  if (!stripe) return null
  let startingAfter: string | undefined
  for (let page = 0; page < 50; page++) {
    const res = await stripe.invoices.list({ customer, limit: 100, ...(status ? { status } : {}), ...(startingAfter ? { starting_after: startingAfter } : {}) })
    const found = (res.data as InvoiceLike[]).find(hit)
    if (found) return found
    startingAfter = res.data[res.data.length - 1]?.id
    if (!res.has_more || !startingAfter) return null
  }
  throw new Error('[finder-invoice] too many invoices to search')
}

export async function invoiceHealthLineFees(opts: { limit: number; exhausted: () => boolean; now?: Date }): Promise<FeeInvoiceRun | null> {
  if (!envFlag('HEALTH_LINE_FEE_INVOICES_ENABLED') || !stripe) return null
  const out: FeeInvoiceRun = { invoiced: 0, ordersBilled: 0, skippedNoCustomer: 0, failed: 0 }
  const now = opts.now ?? new Date()
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString()
  const month = monthOf(now)

  const { data, error } = await db()
    .from('commerce_orders')
    .select('id, owner_space_id, platform_fee_cents, currency, metadata')
    .in('payment_provider', FEE_PROVIDERS)
    .in('status', ['paid', 'fulfilled'])
    .lt('paid_at', monthStart)
    .gt('platform_fee_cents', 0)
    .is('metadata->fee_invoiced', null)
    .order('paid_at', { ascending: true })
    .limit(opts.limit)
  if (error) throw new Error(`[finder-invoice] read failed: ${error.message}`)

  // One batch per Space and currency. An order already claimed by an unfinished batch goes back to that batch.
  const groups = new Map<string, { spaceId: string; currency: string; batch: string | null; rows: FeeRow[] }>()
  for (const r of (data ?? []) as FeeRow[]) {
    if (!r.owner_space_id) continue
    const currency = (r.currency || 'usd').toLowerCase()
    const batch = typeof r.metadata?.fee_batch === 'string' ? (r.metadata.fee_batch as string) : null
    const k = batch ?? `new:${r.owner_space_id}:${currency}`
    const g = groups.get(k) ?? { spaceId: r.owner_space_id, currency, batch, rows: [] }
    g.rows.push(r)
    groups.set(k, g)
  }

  for (const g of groups.values()) {
    if (opts.exhausted()) break
    try {
      const { data: space } = await db().from('spaces').select('stripe_customer_id, name').eq('id', g.spaceId).maybeSingle()
      const customer = (space as { stripe_customer_id?: string | null } | null)?.stripe_customer_id ?? null
      if (!customer) {
        out.skippedNoCustomer++
        console.warn('[finder-invoice] Space has no Stripe customer; its health-line fees wait', { spaceId: g.spaceId, orders: g.rows.length })
        continue
      }
      // ONE invoice per batch. The batch is claimed first, so a retry bills exactly the same orders: it
      // finds the invoice by key and only marks them. Never billed twice, never compared with another set.
      let key = g.batch
      if (!key) {
        const fresh = g.rows.map((r) => r.id).sort()
        key = `${g.spaceId}:${month}:${g.currency}:${createHash('sha256').update(fresh.join(',')).digest('hex').slice(0, 12)}`
        await claimBatch(fresh, key)
      }
      const batchRows = await readBatch(key)
      if (!batchRows.length) continue
      const ids = batchRows.map((r) => r.id).sort()
      const unbilled = batchRows.filter((r) => !r.metadata?.fee_invoiced).map((r) => r.id)
      // An order refunded before its fee is on an invoice is never billed; one already billed keeps its fee.
      const billable = batchRows.filter((r) => !!r.metadata?.fee_invoiced || r.status === 'paid' || r.status === 'fulfilled')
      const total = billable.reduce((sum, r) => sum + r.platform_fee_cents, 0)
      // A finished invoice billed the batch as it stood when its line went on: all of it, or all but a later refund.
      const totalAll = batchRows.reduce((sum, r) => sum + r.platform_fee_cents, 0)
      if (total === 0 && !batchRows.some((r) => r.metadata?.fee_invoiced)) {
        console.warn('[finder-invoice] every order in a batch was refunded before billing; nothing to bill', { key })
        continue
      }

      // A finished invoice for nothing (two overlapping passes: one emptied the draft, the other finalized it)
      // is passed over, and the batch gets a fresh invoice keyed after it, so the fee is never lost.
      const emptied = (i: InvoiceLike) => i.status !== 'draft' && (i.total ?? 0) === 0
      const dead = await findInvoice(customer, undefined, (i) => i.metadata?.health_line_fees === key && emptied(i) && total > 0)
      let invoice = (await findInvoice(customer, undefined, (i) => i.metadata?.health_line_fees === key && !(emptied(i) && total > 0))) as Stripe.Invoice | null
      if (!invoice) {
        invoice = await stripe.invoices.create({
          customer,
          collection_method: 'send_invoice',
          days_until_due: DUE_DAYS,
          pending_invoice_items_behavior: 'exclude',
          auto_advance: true,
          currency: g.currency,
          description: `Frequency finder's fee on ${ids.length} health-line sale${ids.length === 1 ? '' : 's'} paid before ${month}-01`,
          metadata: { health_line_fees: key, space_id: g.spaceId, orders: String(ids.length) },
        }, { idempotencyKey: `health-fees-invoice-${key}${dead?.id ? `-after-${dead.id}` : ''}` })
      }
      if (!invoice.id) throw new Error('invoice has no id')
      if (invoice.status === 'draft') {
        // A draft with no line yet (a fresh one, or one whose line call failed last pass) gets its line now.
        // A draft whose line no longer matches (a batch order was refunded before it was sent) has that line
        // replaced, so a refunded sale is never billed and the rest are never stuck.
        if ((invoice.total ?? 0) !== total) {
          if ((invoice.total ?? 0) !== 0) {
            const lines = await stripe.invoiceItems.list({ invoice: invoice.id, limit: 100 })
            for (const line of lines.data) await stripe.invoiceItems.del(line.id)
          }
          await stripe.invoiceItems.create({
            customer,
            invoice: invoice.id,
            amount: total,
            currency: g.currency,
            description: `Finder's fee, ${ids.length} health-line sale${ids.length === 1 ? '' : 's'}`,
          }, { idempotencyKey: `health-fees-item-${invoice.id}-${total}` })
          invoice = await stripe.invoices.retrieve(invoice.id)
        }
        if (invoice.total !== total) throw new Error(`draft total ${invoice.total} is not the fees ${total}; left for a person`)
        // Re-read right before finalizing: another pass may have changed the line since.
        const fresh = await stripe.invoices.retrieve(invoice.id)
        if (fresh.status !== 'draft' || fresh.total !== total) throw new Error(`draft changed under this pass (total ${fresh.total}); retried next pass`)
        invoice = await stripe.invoices.finalizeInvoice(invoice.id as string, { auto_advance: true })
      }
      // Never mark orders against an invoice that does not bill exactly their fees.
      if (!invoice.id || (invoice.total !== total && invoice.total !== totalAll)) throw new Error(`invoice total ${invoice.total} is not the fees ${total}; orders left unmarked`)
      out.invoiced++
      out.ordersBilled += await markBilled(unbilled, invoice.id)
    } catch (err) {
      out.failed++
      console.error('[finder-invoice] could not bill a Space; retried next pass', { spaceId: g.spaceId, err })
    }
  }
  return out
}

/**
 * True when the Space has a finder's fee invoice open past its due date: the health-line checkout then
 * refuses until it is paid. Fails open (false) when Stripe cannot be read, so an outage never stops a sale.
 */
export async function healthLineFeesOverdue(spaceId: string): Promise<boolean> {
  if (!envFlag('HEALTH_LINE_FEE_INVOICES_ENABLED') || !stripe) return false
  try {
    const { data: space } = await db().from('spaces').select('stripe_customer_id').eq('id', spaceId).maybeSingle()
    const customer = (space as { stripe_customer_id?: string | null } | null)?.stripe_customer_id ?? null
    if (!customer) return false
    const nowSec = Math.floor(Date.now() / 1000)
    return !!(await findInvoice(customer, 'open', (i) => i.metadata?.space_id === spaceId && !!i.metadata?.health_line_fees && typeof i.due_date === 'number' && i.due_date < nowSec))
  } catch (err) {
    console.error('[finder-invoice] could not read open fee invoices; checkout stays open', { spaceId, err })
    return false
  }
}
