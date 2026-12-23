import 'server-only'
import Link from 'next/link'
import { Field, Input } from '@/components/ui/field'
import type { SupabaseClient } from '@supabase/supabase-js'
import { requireAdmin } from '@/lib/admin/guard'
import { createAdminClient } from '@/lib/supabase/admin'
import { formatCentsFixed } from '@/lib/commerce/types'

const size = 20
const idPattern = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i
type Sale = {
  id: string
  amount_cents: number
  currency: string
  status: string
  stripe_payment_intent_id: string | null
  metadata?: { refund?: { refunded_cents?: number } }
  refund_ledger_pending?: boolean
}
type Row = { kind: 'Gift' | 'Order' | 'Appointment'; sale: Sale; booking?: string }
const fields = 'id,amount_cents,currency,status,stripe_payment_intent_id'

// Never infer a debt from a cancelled appointment. An older payment may have
// a retained fee, a dispute or an already completed refund in another system.
async function readReview(ref: string, page: number): Promise<Row[] | null> {
  try {
    const db: SupabaseClient = createAdminClient()
    if (ref) {
      const [order, gift] = await Promise.all([
        db.from('commerce_orders').select(fields + ',metadata').eq('id',ref).maybeSingle(),
        db.from('space_donations').select(fields + ',refund_ledger_pending').eq('id',ref).maybeSingle(),
      ])
      if (order.error || gift.error) return null
      const rows: Row[] = []
      if (order.data) rows.push({ kind: 'Order', sale: order.data as unknown as Sale })
      if (gift.data) rows.push({ kind: 'Gift', sale: gift.data as unknown as Sale })
      return rows
    }
    const from = (page - 1) * size
    const { data, error } = await db.from('space_bookings')
      .select('id,order:commerce_orders!inner(' + fields + ',metadata)')
      .eq('status','cancelled').is('refund_by_space', null)
      .in('order.status',['paid','fulfilled'])
      .order('cancelled_at',{ ascending:false }).order('id').range(from,from+size)
    if (error || !data) return null
    return (data as unknown as {id:string;order:Sale}[]).map(r => ({kind:'Appointment',booking:r.id,sale:r.order}))
  } catch {
    return null
  }
}

export async function RefundReview({reference, page}: {reference?:string;page?:string}) {
  await requireAdmin('admin', { staff:'finance', staffLevel:'read' })
  const ref = typeof reference === 'string' ? reference.trim() : ''
  const n = typeof page === 'string' && /^[1-9]\d{0,5}$/.test(page) ? Number(page) : 1
  const invalid = !!ref && !idPattern.test(ref)
  const rows = invalid ? null : await readReview(ref,n)
  return (
    <details id="refund-review" open={!!ref || !!page} className="rounded-card border border-border bg-surface p-4 text-body-sm">
      <summary className="cursor-pointer font-semibold text-text">Review past refunds</summary>
      <p className="my-3 text-muted">
        Review cancelled appointments with a paid order and no recorded cancellation instruction.
        Some fees may have been retained under the original policy. Match the charge, successful and pending refunds,
        dispute history and ledger before taking action. This view cannot issue a refund.
      </p>
      <form action="/admin/money#refund-review" method="get" className="flex flex-wrap items-end gap-3">
        <Field label="Order or donation ID" className="min-w-0 grow">
          <Input name="review_sale" defaultValue={ref} maxLength={36} required />
        </Field>
        <button className="min-h-11 px-3 font-medium underline" type="submit">Look up payment</button>
        {ref && <Link className="py-3 underline" href="/admin/money?refund_page=1#refund-review">Show appointments</Link>}
      </form>
      {invalid ? <p role="alert">Enter the full order or donation ID.</p>
        : !rows ? <p role="alert">Payment history is unavailable. Try again later.</p>
          : rows.length === 0 ? <p role="status">{ref ? 'No matching payment record.' : 'No more appointments to review on this page.'}</p>
            : <ul className="my-3 divide-y divide-border">{rows.slice(0,size).map(({kind,sale,booking}) => {
              const partial = sale.metadata?.refund?.refunded_cents
              const validPartial = typeof partial === 'number' && Number.isSafeInteger(partial) && partial > 0 && partial < sale.amount_cents
              return (
                <li key={booking ?? kind + sale.id} className="space-y-1 break-words py-3">
                  <strong>{kind} · {formatCentsFixed(sale.amount_cents,sale.currency)} · {sale.status}</strong>
                  {booking && <p>Booking {booking}</p>}
                  <p>{kind === 'Gift' ? 'Donation' : 'Order'} {sale.id}</p>
                  <p>{sale.stripe_payment_intent_id ? 'Payment ' + sale.stripe_payment_intent_id : 'Missing payment reference'}</p>
                  {sale.status !== 'refunded' && partial != null && (
                    validPartial
                      ? <p>Partial refund recorded · {formatCentsFixed(partial,sale.currency)}</p>
                      : <p>Refund record is inconsistent. Check the original payment.</p>
                  )}
                  {sale.refund_ledger_pending && <p>Ledger reversal pending</p>}
                </li>
              )
            })}</ul>}
      {!ref && <div className="flex gap-4">
        {n>1 && <Link className="py-3 underline" href={'/admin/money?refund_page='+(n-1)+'#refund-review'}>Previous</Link>}
        {rows && rows.length>size && <Link className="py-3 underline" href={'/admin/money?refund_page='+(n+1)+'#refund-review'}>More appointments</Link>}
      </div>}
    </details>
  )
}
