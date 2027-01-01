#!/usr/bin/env node
// LIVE-3641 (owner 2026-12-11, "make sure ... pricing is clear"): every marketing closer said "Pay for your Founding Year
// by March 31, 2027 to lock in the Founding price" and never said the price. They now share one plain line, read off
// FOUNDING_YEAR: Business free until April 1, the Founding Year's price, setup call, refund date, claim-by date.
import { readFileSync } from 'node:fs'
const bad = []
const fy = readFileSync('lib/billing/founding-year.ts', 'utf8')
if (!fy.includes('FOUNDING_YEAR_PLAIN_LINE = `Business is free through ${COLLECTIVE_FOUNDING_ENDS_LABEL}. Pay ${formatCents(FOUNDING_YEAR.priceCents.business)} now') || !fy.includes('Full refund before ${FOUNDING_YEAR.yearStartsLabel}')) bad.push('no plain Founding Year line read off the price and dates')
for (const f of [
  'components/frequency/site/pages/home/frequency-home.tsx',
  'components/frequency/site/pages/courses/courses.tsx',
  'components/frequency/site/pages/spaces/frequency-spaces.tsx',
  'components/frequency/site/pages/features/frequency-features.tsx',
  'components/frequency/site/pages/funnel/frequency-compare.tsx',
  'components/frequency/site/pages/funnel/frequency-for-index.tsx',
  'components/frequency/site/pages/funnel/niche/niche-door.tsx',
  'components/frequency/site/pages/feature-builder/paid-step.tsx',
  'lib/page-editor/templates/how-to-build-community.ts',
]) {
  const src = readFileSync(f, 'utf8')
  if (/lock in the Founding price|locks the Founding price/.test(src)) bad.push(`${f} still says lock in the Founding price`)
  if (!/FOUNDING_YEAR_PLAIN_LINE/.test(src)) bad.push(`${f} does not say the plain Founding Year line`)
}
if (bad.length) { console.error(`LIVE-3641 FAIL:\n - ${bad.join('\n - ')}`); process.exit(1) }
console.log('LIVE-3641 ok: every closer states the Founding Year price, dates and refund in one plain line.')
