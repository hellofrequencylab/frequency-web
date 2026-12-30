'use server'

// PAY A HEALTH-LINE ORDER (LIVE-4985). The one write on /orders/pay/<id>: confirm the address and go to
// the Space's own gateway. AUTHORITY: the signed-in buyer of that order only (lib/commerce/health-pay.ts
// reads the order by id AND buyer). The gateway page is the only place the buyer is sent.

import { redirect } from 'next/navigation'
import { getCallerProfile } from '@/lib/auth'
import { finishPayPalPayment, startHealthLinePayment, startPayPalPayment } from '@/lib/commerce/health-pay'
import { paymentRedirectTarget } from '@/lib/commerce/pay-redirect'

export interface PayState {
  error: string
}

export async function payHealthLineOrder(orderId: string, _prev: PayState | null, formData: FormData): Promise<PayState> {
  const caller = await getCallerProfile()
  if (!caller) return { error: 'Sign in to pay for this order.' }
  const provider = typeof formData.get('provider') === 'string' ? String(formData.get('provider')) : ''
  const result = await startHealthLinePayment(orderId, caller.id, provider, formData)
  if ('error' in result) return { error: result.error }
  // Only the order's own page or a payment gateway we chose (Aikido 1597246484).
  const to = paymentRedirectTarget(result.url)
  if (!to) return { error: 'Could not open the checkout. Try again in a minute.' }
  redirect(to)
}

// PAYPAL AND VENMO (LIVE-4992). The PayPal buttons' two calls. Same authority: the signed-in buyer of
// that order only. The capture is checked against the order's own amount before anything settles.
export async function startPayPalOrder(orderId: string, formData: FormData): Promise<{ paypalOrderId?: string; error?: string }> {
  const caller = await getCallerProfile()
  if (!caller) return { error: 'Sign in to pay for this order.' }
  return startPayPalPayment(orderId, caller.id, formData)
}

export async function capturePayPal(orderId: string, paypalOrderId: string): Promise<{ url?: string; error?: string }> {
  const caller = await getCallerProfile()
  if (!caller) return { error: 'Sign in to pay for this order.' }
  return finishPayPalPayment(orderId, caller.id, String(paypalOrderId ?? ''))
}
