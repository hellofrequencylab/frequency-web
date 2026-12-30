'use client'

import { useActionState } from 'react'
import Link from 'next/link'
import { buttonClasses } from '@/components/ui/button'
import { finishPayPalConnect, type PayPalConnectResult } from '@/lib/commerce/providers/paypal-connect-actions'

// FINISH CONNECTING PAYPAL (LIVE-4992). The one button on PayPal's return page: a form POST, so opening
// the page (or a link to it) never connects anything. The server checks this browser's one-time state.

export function PayPalFinish({ slug, merchantId, state, back }: { slug: string; merchantId: string; state: string; back: string }) {
  const [result, action, pending] = useActionState<PayPalConnectResult | null, FormData>(finishPayPalConnect, null)
  if (result?.ok) {
    return (
      <div className="mt-6 space-y-4">
        <p role="status" className="text-body text-text">{result.message}</p>
        <Link href={back} className={buttonClasses('primary', 'md')}>
          Back to Get paid
        </Link>
      </div>
    )
  }
  return (
    <form action={action} className="mt-6 space-y-3">
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="merchantId" value={merchantId} />
      <input type="hidden" name="state" value={state} />
      <button type="submit" disabled={pending || !!result} className={buttonClasses('primary', 'md')}>
        {pending ? 'Finishing…' : 'Finish'}
      </button>
      {result && (
        <p role="alert" className="text-body-sm text-danger">
          {result.message}
        </p>
      )}
    </form>
  )
}
