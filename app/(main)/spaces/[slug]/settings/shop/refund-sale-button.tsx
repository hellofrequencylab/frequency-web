'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/field'
import { formatCentsFixed } from '@/lib/commerce/types'
import type { RefundableSaleKind } from '@/lib/commerce/space-refunds'
import { refundSpaceSaleAction, retryDonationReceiptAction } from './shop-actions'

// Refund a sale from the Orders tab (LIVE-2550): a shop order, a ticket or a donation. The action
// re-checks the caller (owner or Space admin) and pins the sale to this Space before money moves.
// Two taps on purpose: a refund sends real money back and cannot be undone.
export function RefundSaleButton({
  slug,
  kind,
  id,
  amountLabel,
  remainingCents,
  currency = 'usd',
}: {
  slug: string
  kind: RefundableSaleKind
  id: string
  amountLabel: string
  /** An order's money still with the seller. Given, the seller can send back part of it. */
  remainingCents?: number
  currency?: string
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [asking, setAsking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [amount, setAmount] = useState('')
  const cents = Math.round(Number(amount) * 100)
  const typed = remainingCents !== undefined && amount.trim() !== ''
  const valid = !typed || (cents >= 1 && cents <= remainingCents)
  // The whole amount, typed or left alone, is the ordinary refund.
  const part = typed && valid && cents < remainingCents ? { amountCents: cents, remainingCents } : null

  const run = () =>
    start(async () => {
      setError(null)
      const r = await (part ? refundSpaceSaleAction(slug, kind, id, part) : refundSpaceSaleAction(slug, kind, id))
      if ('error' in r) {
        setError(r.error)
        return
      }
      setAsking(false)
      setAmount('')
      router.refresh()
    })

  return (
    <div className="mt-2 flex flex-wrap items-center gap-1.5">
      {asking ? (
        <>
          {remainingCents !== undefined && (
            <Input
              aria-label={`Amount to refund, up to ${amountLabel}`}
              type="number"
              min="0.01"
              max={remainingCents / 100}
              step="0.01"
              inputMode="decimal"
              placeholder={(remainingCents / 100).toFixed(2)}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              disabled={pending}
              className="w-28"
            />
          )}
          <Button size="sm" variant="danger" onClick={run} disabled={pending || !valid}>
            {pending ? 'Refunding…' : `Refund ${part ? formatCentsFixed(part.amountCents, currency) : amountLabel}`}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setAsking(false)} disabled={pending}>
            Keep
          </Button>
          <span className="text-meta text-muted">{!valid ? `Enter an amount up to ${amountLabel}.` : part ? 'This part goes back to the buyer from your payout. The order stands.' : kind === 'order' ? 'This returns the remaining amount from your payout, subject to any booking policy. Type a smaller amount to send back part.' : 'The full amount goes back to the buyer and comes out of your payout.'}</span>
        </>
      ) : (
        <Button size="sm" variant="ghost" onClick={() => setAsking(true)}>
          <RotateCcw className="h-3.5 w-3.5" />
          Refund
        </Button>
      )}
      {error && (
        <span role="alert" className="text-meta text-danger">
          {error}
        </span>
      )}
    </div>
  )
}

export function RetryDonationReceiptButton({ slug, id }: { slug: string; id: string }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const retry = () => start(async () => {
    setError(null)
    const result = await retryDonationReceiptAction(slug, id)
    if ('error' in result) setError(result.error)
    else router.refresh()
  })
  return (
    <div className="mt-2 flex flex-wrap items-center gap-1.5">
      <span className="text-meta text-muted">Receipt or owner notice needs attention.</span>
      <Button size="sm" variant="ghost" onClick={retry} disabled={pending}>
        {pending ? 'Checking…' : 'Retry missing notices'}
      </Button>
      {error && <span role="alert" className="text-meta text-danger">{error}</span>}
    </div>
  )
}
