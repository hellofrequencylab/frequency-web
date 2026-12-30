// WHERE THE PAY BUTTON MAY SEND A BUYER (Aikido 1597246484). payHealthLineOrder redirects to the URL the
// payment step hands back: the gateway's hosted checkout (OpenNode) or this order's own page on our
// site (the card and PayPal paths settle here). That URL is built server-side today, but it carries a
// value the gateway returned, so the redirect checks it against this short list instead of trusting it:
// a gateway change that answers with some other host fails closed with an error, never an off-site hop.

import { appUrl } from '@/lib/billing/stripe'

/** Hosted checkout hosts a buyer may be sent to. Add a gateway here when one is wired. */
const GATEWAY_HOSTS = new Set(['checkout.opennode.com'])

/** `raw` when it is our own site or an allowed gateway over https, otherwise null. */
export function paymentRedirectTarget(raw: string, ownOrigin: string = appUrl()): string | null {
  let target: URL
  try {
    target = new URL(raw)
  } catch {
    return null
  }
  if (target.username || target.password) return null
  let own: URL | null = null
  try {
    own = new URL(ownOrigin)
  } catch {
    own = null
  }
  if (own && target.origin === own.origin) return target.toString()
  if (target.protocol !== 'https:') return null
  return GATEWAY_HOSTS.has(target.hostname) ? target.toString() : null
}
