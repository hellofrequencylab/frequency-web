#!/usr/bin/env node
// LIVE-4360 (owner 2026-12-16, "It should be more pronounced when someone toggles Want to join Crew? ... From there it
// should be on page checkout"; Join Crew went to /upgrade, "confusing as hell"): on /pricing the Crew switch flips the
// Member step too ("Join The Crew", "Choose a price" in place of "Free"), and the Crew card sells on the page
// (Monthly or Once, an amount, the card form under it) instead of linking to /upgrade. Also: the scrolled site menu
// keeps its frost, so page text no longer reads through the menu links.
//
//   node scripts/probes/LIVE-4360.mjs
import { existsSync, readFileSync } from 'node:fs'

const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const bad = []

const page = read('components/frequency/site/pages/pricing/frequency-pricing.tsx')
if (!/<CrewScope>\s*<PlanLadder/.test(page)) bad.push('the Crew scope does not wrap the plan ladder, so the Member step cannot flip with the card')
if (!/className="pl-crew-tag" data-crew-show="on">\s*Join The Crew/.test(page)) bad.push('the Member step has no "Join The Crew" line for Crew on')
if (!/data-crew-show="on">[\s\S]{0,200}<strong>Choose a price<\/strong>/.test(page)) bad.push('the Member step does not say "Choose a price" with Crew on')
if (!/<CrewCheckout amounts=\{view\.amounts\} \/>/.test(page)) bad.push('the Crew card does not sell through the on-page Crew checkout')

const island = read('components/frequency/site/pages/pricing/crew-checkout.tsx')
if (!/startMembershipCheckout\(amount, rhythm === 'once' \? 'once' : 'monthly'\)/.test(island)) bad.push('the Crew checkout does not start the Crew session (monthly or once)')
if (!/<CheckoutPanel/.test(island) || !/\.clientSecret\b/.test(island) || !/\.url\b/.test(island)) bad.push('the Crew checkout does not mount the card form with a hosted fallback')
if (!/forceHosted: true/.test(island)) bad.push('the Crew checkout fallback cannot reach the hosted page')
if (!/settleMembershipCheckoutAction\(/.test(island)) bad.push('a monthly Crew join does not settle from the page')
if (!/fd\.set\('next', `\/pricing\?crew=/.test(island)) bad.push('a signed-out visitor is not brought back to /pricing with the Crew card open')
if (/href=["'`]\/upgrade/.test(island)) bad.push('the Crew checkout still links to /upgrade')

const shell = read('app/themes/frequency/site-shell.css')
const scrolled = /header\.nav\.is-scrolled \{([^}]*)\}/.exec(shell)?.[1] ?? ''
if (!/(^|[^-])backdrop-filter: blur\(/.test(scrolled)) bad.push('the scrolled site menu has no unprefixed backdrop-filter, so the build ships it with no frost')

if (bad.length) {
  console.error('LIVE-4360 open:\n - ' + bad.join('\n - '))
  process.exit(1)
}
console.log('LIVE-4360 ok: the Crew switch flips the Member step, Crew sells on /pricing, and the scrolled menu keeps its frost.')
