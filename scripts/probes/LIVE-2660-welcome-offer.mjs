#!/usr/bin/env node
// LIVE-2660: after the Founding close, a new Space owner's welcome clock runs 7 days and, while it is live,
// checkout applies the 10% first-year coupon to Business or Collective, server side, never stacked.
import { readFileSync, existsSync } from 'node:fs'
const offer = readFileSync('lib/offers/operator-offer.ts', 'utf8')
const server = readFileSync('lib/offers/operator-offer-server.ts', 'utf8')
const co = readFileSync('lib/billing/space-plan-checkout.ts', 'utf8')
const bad = []
if (!/const OFFER_HOURS = 7 \* 24/.test(offer)) bad.push('the welcome clock is not 7 days')
if (!/percentOff: 10/.test(offer) || !/months: 12/.test(offer)) bad.push('the welcome offer is not 10% for the first year')
if (!/offerEndsAtMs\(startedAtMs, null\)/.test(server)) bad.push('the welcome clock is still capped by the beta end (born expired after launch)')
if (!/< FOUNDING_CLOSE_MS\) return false/.test(server)) bad.push('beta owners would get a second, later discount')
if (!/export async function operatorOfferLive/.test(server)) bad.push('checkout cannot read a live welcome clock')
if (!existsSync('lib/billing/welcome-coupon.ts') || !/duration: 'repeating'/.test(readFileSync('lib/billing/welcome-coupon.ts', 'utf8'))) bad.push('no welcome coupon definition')
if (!/!baseLocked && !hasBetaGrant && !foundingYear && !networkCoupon/.test(co)) bad.push('the welcome coupon can stack with another offer')
if (!/discounts: \[\{ coupon: sessionCoupon \}\]/.test(co)) bad.push('checkout never applies the welcome coupon')
if (!/welcomeSessionExpiresAt\(welcome\.endsAtMs/.test(co)) bad.push('a welcome checkout can outlive the clock')
// The emails: no new send, one dated line on the existing day 1, 3 and 7 owner emails, free-plan owners only.
const emails = readFileSync('lib/marketing/operator-emails.ts', 'utf8')
const send = readFileSync('lib/marketing/operator-lifecycle.ts', 'utf8')
if (!/parts\.day !== 0 && parts\.welcomeEndsLabel/.test(emails)) bad.push('the owner emails never mention a live welcome offer')
if (!/welcomeEndsLabelFor\(profile\.meta/.test(send) || !/\(space\.plan \?\? 'free'\) !== 'free'/.test(send)) bad.push('the email send does not read the clock, or tells a paying owner')
if (bad.length) {
  console.error(bad.join('\n'))
  process.exit(1)
}
console.log('LIVE-2660 welcome offer: ok')
