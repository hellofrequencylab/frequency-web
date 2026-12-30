import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createAdminClient } from '@/lib/supabase/admin'
import { stripe } from '@/lib/billing/stripe'
import { envFlag } from '@/lib/env/string'

// THE HEALTH-LINE FINDER'S FEE INVOICE (LIVE-4986). A card (NMI) or Bitcoin (OpenNode) sale pays the
// Space straight into its own account, so Frequency's finder's fee (the order's platform_fee_cents, set
// at checkout by the same rate rules as every sale, ADR-1978) cannot be taken as the money moves. Once a
// month it is billed instead: every paid order from before this month that has not been billed yet is
// summed per Space and currency and put on ONE Stripe invoice to the Space's plan customer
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

  // One invoice per Space and currency.
  const groups = new Map<string, { spaceId: string; currency: string; rows: FeeRow[] }>()
  for (const r of (data ?? []) as FeeRow[]) {
    if (!r.owner_space_id) continue
    const currency = (r.currency || 'usd').toLowerCase()
    const k = `${r.owner_space_id}:${currency}`
    const g = groups.get(k) ?? { spaceId: r.owner_space_id, currency, rows: [] }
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
      const ids = g.rows.map((r) => r.id).sort()
      const total = g.rows.reduce((sum, r) => sum + r.platform_fee_cents, 0)
      // ONE invoice per Space, month and currency. A retry in the same month finds it and only marks the
      // orders, so a cut-short run can under-bill a straggler but never bills an order twice.
      const key = `${g.spaceId}:${month}:${g.currency}`

      const existing = await stripe.invoices.list({ customer, limit: 100 })
      let invoice = existing.data.find((i) => i.metadata?.health_line_fees === key) ?? null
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
        }, { idempotencyKey: `health-fees-invoice-${key}` })
      }
      if (!invoice.id) throw new Error('invoice has no id')
      if (invoice.status === 'draft') {
        // A draft with no line yet (a fresh one, or one whose line call failed last pass) gets its line now.
        if ((invoice.total ?? 0) === 0) {
          await stripe.invoiceItems.create({
            customer,
            invoice: invoice.id,
            amount: total,
            currency: g.currency,
            description: `Finder's fee, ${ids.length} health-line sale${ids.length === 1 ? '' : 's'}`,
          }, { idempotencyKey: `health-fees-item-${key}` })
          invoice = await stripe.invoices.retrieve(invoice.id)
        }
        if (invoice.total !== total) throw new Error(`draft total ${invoice.total} is not the fees ${total}; left for a person`)
        invoice = await stripe.invoices.finalizeInvoice(invoice.id as string, { auto_advance: true })
      }
      // Never mark orders against an invoice that does not bill exactly their fees.
      if (!invoice.id || invoice.total !== total) throw new Error(`invoice total ${invoice.total} is not the fees ${total}; orders left unmarked`)
      out.invoiced++
      out.ordersBilled += await markBilled(ids, invoice.id)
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
    const open = await stripe.invoices.list({ customer, status: 'open', limit: 100 })
    const nowSec = Math.floor(Date.now() / 1000)
    return open.data.some((i) => i.metadata?.space_id === spaceId && !!i.metadata?.health_line_fees && typeof i.due_date === 'number' && i.due_date < nowSec)
  } catch (err) {
    console.error('[finder-invoice] could not read open fee invoices; checkout stays open', { spaceId, err })
    return false
  }
}
