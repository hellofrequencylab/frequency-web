#!/usr/bin/env node
// LIVE-3600 (owner cards 2026-12-11, offer audit): /pricing leads with ONE offer, the Founding Year, until March 31.
// The hero states it against the regular year with what it includes and the refund, and shows no seat counter. The
// Founding Year carries the setup call and a full refund before the paid year starts. The course bonus runs in two
// stages: the live run when paid by February 3 Pacific, the recordings and a seat in the next live run through March 31.
// Fails on the tree before: the hero sold Business monthly, Collective and "146 of 150" seats.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const bad = []
const page = read('components/frequency/site/pages/pricing/frequency-pricing.tsx')
const boc = read('lib/courses/boc-offer.ts')
const fy = read('lib/billing/founding-year.ts')
const faq = read('app/(marketing)/pricing/pricing-faq.ts')

if (/function seatLine\(|of \$\{FOUNDING_YEAR\.seatCap\} left|Founder seats left/.test(page)) bad.push('/pricing still shows a Founder seat counter')
if (/collectiveDeal/.test(page)) bad.push('the /pricing hero or closer still sells Collective beside the Founding Year')
if (!/aria-label="The Founding Year"/.test(page)) bad.push('the /pricing hero does not carry the one Founding Year offer')
if (!/\['Setup', FOUNDING_YEAR_SETUP_LINE\]/.test(page) || !/\['Refund', FOUNDING_YEAR_REFUND_LINE\]/.test(page)) bad.push('the Founding Year card does not carry the setup call and the refund')
if (!/FOUNDING_YEAR_REFUND_LINE = `Full refund any time before \$\{FOUNDING_YEAR\.yearStartsLabel\}`/.test(fy)) bad.push('the refund line is not read off the paid year start')
if (!/FOUNDING_YEAR_REFUND_LINE/.test(faq) || !/FOUNDING_YEAR_SETUP_LINE/.test(faq)) bad.push('the pricing FAQ does not state the setup call and the refund')
if (!boc.includes('BOC_BONUS_ENDS_MS = Date.parse(LAUNCH_AT)') || !boc.includes("if (nowMs < BOC_BONUS_ENDS_MS) return 'recordings'")) bad.push('recordings must close at launch')
if (!/'recordings'/.test(boc) || !/seat in the next live run/.test(boc)) bad.push('the recordings stage does not name the recordings and the next live run')

if (bad.length) {
  console.error(`LIVE-3600 FAIL:\n - ${bad.join('\n - ')}`)
  process.exit(1)
}
console.log('LIVE-3600 ok: /pricing leads with the Founding Year alone, with setup, refund and the two-stage course bonus.')
