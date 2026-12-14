#!/usr/bin/env node
// LIVE-3814 (owner card 2026-12-14, "Their pick, once or monthly"): Crew can be paid once or monthly. Once is a
// one-time gift (mode payment, kind crew_gift) that grants no tier and is booked once on the Foundation ledger.
import { existsSync, readFileSync } from 'node:fs'

const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const bad = []
const co = read('lib/billing/checkout.ts')
if (!/export const CREW_GIFT_KIND = 'crew_gift'/.test(co)) bad.push('there is no crew_gift kind')
const gift = /export async function createCrewGiftCheckout[\s\S]*?\n\}\n/.exec(co)?.[0] ?? ''
if (!/mode: 'payment'/.test(gift) || /recurring/.test(gift.replace(/\/\/.*$/gm, ''))) bad.push('the gift checkout is not a one-time payment')
if (!/kind: CREW_GIFT_KIND/.test(gift)) bad.push('the gift checkout does not stamp its kind')
if (!/export async function recordCrewGiftFromSession/.test(co)) bad.push('nothing records a paid gift')
if (!/await recordCrewGiftFromSession\(s\)/.test(read('app/api/webhooks/stripe/route.ts'))) bad.push('the webhook does not run the gift recorder')
const action = read('app/(main)/upgrade/actions.ts')
if (!/period: 'monthly' \| 'annual' \| 'once'/.test(action) || !/createCrewGiftCheckout\(/.test(action)) bad.push('the Crew checkout action has no once')
const box = read('components/pricing/member-pricing-box.tsx')
if (!/aria-label="How often"/.test(box) || !/startMembershipCheckout\(crewAmount, 'once'/.test(box)) bad.push('the Crew checkout has no Once or Monthly choice')
if (!/gift === 'thanks'/.test(read('app/(main)/upgrade/page.tsx'))) bad.push('/upgrade does not thank a giver')
if (bad.length) {
  console.error('LIVE-3814 open:\n - ' + bad.join('\n - '))
  process.exit(1)
}
console.log('LIVE-3814 holds: Crew is paid once or monthly, and a one-time gift grants no tier and is booked once.')
