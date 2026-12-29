'use server'

// PAY A HEALTH-LINE ORDER (LIVE-4985). The one write on /orders/pay/<id>: confirm the address and go to
// the Space's own gateway. AUTHORITY: the signed-in buyer of that order only (lib/commerce/health-pay.ts
// reads the order by id AND buyer). The gateway page is the only place the buyer is sent.

import { redirect } from 'next/navigation'
import { getCallerProfile } from '@/lib/auth'
import { startHealthLinePayment } from '@/lib/commerce/health-pay'

export interface PayState {
  error: string
}

export async function payHealthLineOrder(orderId: string, _prev: PayState | null, formData: FormData): Promise<PayState> {
  const caller = await getCallerProfile()
  if (!caller) return { error: 'Sign in to pay for this order.' }
  const provider = typeof formData.get('provider') === 'string' ? String(formData.get('provider')) : ''
  const result = await startHealthLinePayment(orderId, caller.id, provider, formData)
  if ('error' in result) return { error: result.error }
  redirect(result.url)
}
