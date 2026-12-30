'use server'

// CONNECT A SPACE'S OWN PAYPAL ACCOUNT (LIVE-4991). Layer 2 of the payment strategy (owner 2026-12-29,
// "Yes, all three layers"): the Space links its own PayPal business account through PayPal's seller
// onboarding, so buyers pay that account directly with PayPal or Venmo. Frequency never holds the money.
//
//   startPayPalConnect   a single-use PayPal onboarding link, tracking_id = the Space id
//   finishPayPalConnect  PayPal sends the owner back with merchantIdInPayPal; PayPal's own record must
//                        name this Space (tracking_id) and say the account can take payments before the
//                        row goes live. The query string alone is never trusted.
//   disconnectPayPal     deletes the row, refused while a PayPal payment is still in flight
//
// AUTHORITY: the owner or an active admin (gateway-authority.ts), re-proved on every call. Closed while
// PAYPAL_PAYMENTS_ENABLED is off or Frequency's partner credentials are unset (paypalReady).

import { revalidatePath } from 'next/cache'
import { appUrl } from '@/lib/billing/stripe'
import { gatewayAuthority } from './gateway-authority'
import { createSellerReferral, paypalReady, readSellerStatus } from './paypal'
import { pendingHealthLineOrderCount, removeHealthLineAccount, saveHealthLineAccount } from './accounts'

interface PayPalConnectResult {
  ok: boolean
  message: string
  url?: string
}

const NOT_ALLOWED = 'Only the owner or an admin of this Space can connect PayPal.'

async function authorise(slug: string) {
  if (!paypalReady()) return null
  return gatewayAuthority(slug)
}

export async function startPayPalConnect(slug: string): Promise<PayPalConnectResult> {
  const who = await authorise(slug)
  if (!who) return { ok: false, message: NOT_ALLOWED }
  const url = await createSellerReferral(who.spaceId, `${appUrl()}/spaces/${encodeURIComponent(slug)}/settings/payments/paypal`)
  if (!url) return { ok: false, message: 'Could not reach PayPal. Try again in a minute.' }
  return { ok: true, message: 'Opening PayPal.', url }
}

export async function finishPayPalConnect(slug: string, merchantId: string): Promise<PayPalConnectResult> {
  const who = await authorise(slug)
  if (!who) return { ok: false, message: NOT_ALLOWED }
  const status = await readSellerStatus(merchantId)
  if (!status || status.trackingId !== who.spaceId) {
    return { ok: false, message: 'PayPal did not confirm this account for this Space. Start again from Get paid.' }
  }
  if (!status.ready) {
    return { ok: false, message: 'PayPal says this account cannot take payments yet. Confirm your email with PayPal, then connect again.' }
  }
  const saved = await saveHealthLineAccount({
    spaceId: who.spaceId,
    provider: 'paypal',
    keys: { merchantId: status.merchantId },
    keyHint: status.merchantId.slice(-4),
    createdBy: who.profileId,
  })
  if (!saved) return { ok: false, message: 'PayPal confirmed the account, but it could not be saved. Try again later.' }
  revalidatePath(`/spaces/${slug}/settings/payments`)
  return { ok: true, message: 'PayPal is connected. Buyers can now pay you with PayPal or Venmo.' }
}

export async function disconnectPayPal(slug: string): Promise<PayPalConnectResult> {
  const who = await authorise(slug)
  if (!who) return { ok: false, message: NOT_ALLOWED }
  const n = await pendingHealthLineOrderCount(who.spaceId, 'paypal')
  if (n === null) return { ok: false, message: 'Could not check this account right now. Try again.' }
  if (n > 0) return { ok: false, message: `${n === 1 ? 'An order is' : `${n} orders are`} still being paid with PayPal. Try again once ${n === 1 ? 'it is' : 'they are'} paid.` }
  const removed = await removeHealthLineAccount(who.spaceId, 'paypal')
  if (!removed) return { ok: false, message: 'Could not disconnect. Try again.' }
  revalidatePath(`/spaces/${slug}/settings/payments`)
  return { ok: true, message: 'PayPal is disconnected. You can still see past PayPal payments in PayPal.' }
}
