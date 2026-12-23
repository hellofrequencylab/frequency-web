import Link from 'next/link'
import { formatCentsFixed } from '@/lib/commerce/types'
import { Badge, type BadgeTone } from '@/components/ui/badge'
import type { CommerceOrder } from '@/lib/commerce/orders'
import type { TransferStatus } from '@/lib/commerce/transfers'

// A SELLER'S SHARE OF A SPLIT ORDER (LIVE-624, ADR-1616). One line under an order on every surface
// that lists a seller's sales (the Space Shop Orders tab, the maker console): what share of how many
// sellers' order this was, what reaches them after the fee, and where their payout stands. It reads
// `order.share`, which only a seller's own read sets, so a destination order, the buyer's view and
// the operator's view render nothing here. Server component; decides nothing about who may see it.

/** Where a seller's payout stands, in their words. */
export const SHARE_STATUS: Record<TransferStatus, { label: string; tone: BadgeTone }> = {
  planned: { label: 'Payout on its way', tone: 'neutral' },
  created: { label: 'Paid out', tone: 'success' },
  failed: { label: "Payout delayed. We're retrying it.", tone: 'warning' },
  reversed: { label: 'Payout reversed', tone: 'neutral' },
  cancelled: { label: 'Refunded before payout', tone: 'neutral' },
}

export function OrderShareNote({ order }: { order: CommerceOrder }) {
  const s = order.share
  if (!s) return null
  const status = SHARE_STATUS[s.transferStatus]
  // One card payment covers every seller, so no seller can refund it alone.
  const refundable = order.status === 'paid' || order.status === 'fulfilled'
  return (
    <div data-order-share={s.transferStatus} className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-meta text-muted">
      <span>
        Your share of a {order.sellerCount}-seller order. {formatCentsFixed(s.netCents, order.currency)} to you after a{' '}
        {formatCentsFixed(s.feeCents, order.currency)} fee.
      </span>
      <Badge tone={status.tone}>{status.label}</Badge>
      {s.reversedCents > 0 && s.transferStatus !== 'reversed' && (
        <span>{formatCentsFixed(s.reversedCents, order.currency)} pulled back.</span>
      )}
      {refundable && (
        <p data-split-refund className="w-full">
          Frequency staff handle refunds on this order, because one payment covers every seller. To ask for one,{' '}
          <Link href="/support" className="font-semibold text-primary-strong underline">
            message support
          </Link>{' '}
          with order <span className="select-all break-all">{order.id}</span> and what to refund.
        </p>
      )}
    </div>
  )
}
