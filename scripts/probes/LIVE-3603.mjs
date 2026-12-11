#!/usr/bin/env node
// LIVE-3603 (owner card 2026-12-11 "One name: Founding Year"; Daniel "make sure it's all cohesive"): every pricing
// surface tells one story. The only paid offer name is the Founding Year, monthly reads as Business free until
// February 1, no offer tag says "Creator Beta", every /for door's cost answer names the Founding Year, the setup call
// rides only the Year, and help no longer promises a locked rate to monthly Business. Fails on the tree before.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const bad = []
const page = read('components/frequency/site/pages/pricing/frequency-pricing.tsx')
const faq = read('app/(marketing)/pricing/pricing-faq.ts')
const month = read('lib/billing/founding-month.ts')
const studio = read('components/frequency/site/pages/create-space/create-space-studio.tsx')
const funnel = read('lib/marketing/funnel-config.ts')
const getPaid = read('content/help/spaces/get-paid.md')

if (/Creator Beta offer|`Creator Beta · /.test(page)) bad.push('/pricing still tags the offer "Creator Beta"')
if (/'Claim a Founding Business seat'|tag: '[^']*Founding Business/.test(page)) bad.push('/pricing still sells a "Founding Business"')
if (/\['Setup', 'We build your Space/.test(page)) bad.push('monthly Business still carries the setup call (it rides the Founding Year)')
if (/Founding Business takes the same seats/.test(faq)) bad.push('the pricing FAQ still names "Founding Business"')
if (/`Founding Business: free through/.test(month) || /return `[^`]*15-minute call/.test(month)) bad.push('the monthly note still names "Founding Business" or the setup call')
if (/Your Founding Business seat/.test(studio)) bad.push('the Space builder still names a "Founding Business seat"')
if (/two months free if you pay for the year/.test(funnel) || !/const FOUNDING_YEAR_LEAD = /.test(funnel)) bad.push('the /for cost answers do not name the Founding Year')
if (/A Founding Business keeps its locked rate/.test(getPaid)) bad.push('help promises a locked rate to monthly Business')

if (bad.length) {
  console.error(`LIVE-3603 FAIL:\n - ${bad.join('\n - ')}`)
  process.exit(1)
}
console.log('LIVE-3603 ok: one paid offer name, the Founding Year, on every pricing surface.')
