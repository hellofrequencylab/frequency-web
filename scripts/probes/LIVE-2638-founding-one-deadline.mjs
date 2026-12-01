#!/usr/bin/env node
// LIVE-2638: before the Founding close an expired personal offer clock takes nothing away at checkout,
// no new personal clock starts, and the header strip counts down to the shared Founding close.
import { readFileSync } from 'node:fs'
const server = readFileSync('lib/offers/operator-offer-server.ts', 'utf8')
const policy = readFileSync('lib/offers/offer-bar-policy.ts', 'utf8')
const page = readFileSync('app/(main)/offer/page.tsx', 'utf8')
const layout = readFileSync('app/(main)/layout.tsx', 'utf8')
const bad = []
const closedFn = server.slice(server.indexOf('export async function operatorOfferClosed'))
if (!/collectiveFoundingOpen\(\)\) return false/.test(closedFn.slice(0, 400))) bad.push('an expired clock still removes Founding pricing before the Founding close')
const startFn = server.slice(server.indexOf('export async function startOperatorOffer'))
if (!/collectiveFoundingOpen\(\)\) return existing/.test(startFn.slice(0, 700))) bad.push('a personal clock still starts before the Founding close')
if (!/shared: true/.test(server) || !/endsAtMs: FOUNDING_CLOSE_MS/.test(server)) bad.push('the strip does not count to the shared Founding close')
if (!/if \(state\.shared\) return state/.test(policy)) bad.push('the beta display policy hides the shared countdown')
if (!/sharedDeadline \? null : await startOperatorOffer/.test(page)) bad.push('/offer still starts a personal clock before the Founding close')
if (!/offerDisplayState\.shared/.test(layout)) bad.push('the strip has no shared Founding label')
if (bad.length) {
  console.error(bad.join('\n'))
  process.exit(1)
}
console.log('LIVE-2638 one deadline through the Founding close: ok')
