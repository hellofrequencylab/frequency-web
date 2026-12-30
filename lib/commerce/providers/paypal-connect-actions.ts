'use server'

// CONNECT A SPACE'S OWN PAYPAL ACCOUNT (LIVE-4991). Layer 2 of the payment strategy (owner 2026-12-29,
// "Yes, all three layers"): the Space links its own PayPal business account through PayPal's seller
// onboarding, so buyers pay that account directly with PayPal or Venmo. Frequency never holds the money.
//
//   startPayPalConnect   a single-use PayPal onboarding link, tracking_id = the Space id
//   finishPayPalConnect  PayPal sends the owner back with merchantIdInPayPal; the return page shows a
//                        Finish button (a POST, never a mutation on GET). It needs the signed one-time
//                        state cookie this browser got when it started (paypal-connect-state.ts), and
//                        PayPal's own record must name this Space (tracking_id) and say the account can
//                        take payments before the row goes live. The query string alone is never trusted.
//   disconnectPayPal     deletes the row, refused while a PayPal payment is still in flight
//
// AUTHORITY: the owner or an active admin (gateway-authority.ts), re-proved on every call. Closed while
// PAYPAL_PAYMENTS_ENABLED is off or Frequency's partner credentials are unset (paypalReady).

import { revalidatePath } from 'next/cache'
import { cookies } from 'next/headers'
import { appUrl } from '@/lib/billing/stripe'
import { gatewayAuthority } from './gateway-authority'
import { createSellerReferral, paypalReady, readSellerStatus } from './paypal'
import { pendingHealthLineOrderCount, removeHealthLineAccount, saveHealthLineAccount } from './accounts'
import { PAYPAL_CONNECT_COOKIE, PAYPAL_CONNECT_MAX_AGE_S, mintPayPalConnectState, payPalConnectStateMatches } from './paypal-connect-state'

export interface PayPalConnectResult {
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
  const state = mintPayPalConnectState(who.spaceId, who.profileId)
  if (!state) return { ok: false, message: 'PayPal cannot be connected right now. Try again later.' }
  const back = `${appUrl()}/spaces/${encodeURIComponent(slug)}/settings/payments/paypal`
  const url = await createSellerReferral(who.spaceId, `${back}?state=${encodeURIComponent(state.nonce)}`)
  if (!url) return { ok: false, message: 'Could not reach PayPal. Try again in a minute.' }
  // Lax, so it rides PayPal's top-level redirect back here; httpOnly, so no script can read it.
  ;(await cookies()).set(PAYPAL_CONNECT_COOKIE, state.cookie, {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    path: '/',
    maxAge: PAYPAL_CONNECT_MAX_AGE_S,
  })
  return { ok: true, message: 'Opening PayPal.', url }
}

const STALE = 'This PayPal link has already been used or was started somewhere else. Start again from Get paid.'

/** The return page's Finish button (a form POST). */
export async function finishPayPalConnect(_prev: PayPalConnectResult | null, formData: FormData): Promise<PayPalConnectResult> {
  const field = (k: string) => (typeof formData.get(k) === 'string' ? String(formData.get(k)) : '')
  const slug = field('slug')
  const merchantId = field('merchantId')
  const nonce = field('state')
  const who = await authorise(slug)
  if (!who) return { ok: false, message: NOT_ALLOWED }
  // Single use: the cookie is consumed before anything else, whatever the outcome.
  const jar = await cookies()
  const held = jar.get(PAYPAL_CONNECT_COOKIE)?.value
  jar.delete(PAYPAL_CONNECT_COOKIE)
  if (!payPalConnectStateMatches(held, { spaceId: who.spaceId, profileId: who.profileId, nonce })) return { ok: false, message: STALE }
  const status = await readSellerStatus(merchantId)
  if (!status || status.trackingId !== who.spaceId) {
    return { ok: false, message: 'PayPal did not confirm this account for this Space. Start again from Get paid.' }
  }
  if (!status.ready) {
    return { ok: false, message: 'PayPal says this account cannot take payments yet. Confirm your email with PayPal, then connect again.' }
  }
  // Re-prove authority after the PayPal call, as the health-line connect does: a seat can end while it runs.
  const still = await authorise(slug)
  if (!still || still.spaceId !== who.spaceId || still.profileId !== who.profileId) return { ok: false, message: NOT_ALLOWED }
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
