// LIVE-3049 (owner 2026-12-03, "make the founder pricing RELEVANT. If you hide the price the deal isn't a deal ...
// Demonstrate the value", and "go through this entire page and fix it"): every Founder price on /pricing is set
// against the regular price it beats, in plain sight, with what it saves; the steps line up; the countdown counts to
// the day Founding seats close (owner card: "Founding seats close Jan 31"). Reads the source.
import { readFileSync } from 'node:fs'

const read = (f) => readFileSync(f, 'utf8')
const bad = []
const body = read('components/frequency/site/pages/pricing/frequency-pricing.tsx')
const css = read('app/themes/frequency/site-pages-b.css')
const route = read('app/(marketing)/pricing/page.tsx')

if (!/function DealBlock\(/.test(body) || !/<span>Regular price<\/span>/.test(body)) bad.push('the plan card does not show the regular price beside the Founder price')
if (!/\['You save',/.test(body)) bad.push('the plan card does not say what the Founder price saves')
if (!/yearlyFromMonthly\(centsOf\(o\.listAnchor\) \?\? o\.monthlyCents\)/.test(body)) bad.push('the Founding Year is not set against the regular yearly price')
if (!/<s>\{deal\.regular\}<\/s>/.test(body)) bad.push('the ladder steps do not strike the regular price above the Founder price')
// Since the owner card of 2026-12-11 ("Founding Year only, rest below") the hero carries the one Founding Year, struck
// against the regular year; Collective's Founder price stays on its card one click down.
if (!/pb-hf-plan/.test(body) || !/<s>\{`\$\{dollarsFromCents\(yearlyFromMonthly\(business\.monthlyCents\)\)\}\/yr`\}<\/s>/.test(body)) bad.push('the hero does not set the Founding Year against the regular year')
if (/\.pl-step:nth-child\(4\)\{min-height/.test(css) || !/\.pl-steps\{[^}]*align-items:stretch/.test(css)) bad.push('the ladder steps are still different heights')
if (!/COLLECTIVE_FOUNDING_ENDS_AT/.test(route) || /BETA_PHASES/.test(route)) bad.push('the countdown does not count to the day Founding seats close')
// Owner card 2026-12-11 "One name: Founding Year": the pill names the Founding Year, not "Creator Beta".
if (!body.includes('Founding Year · closes')) bad.push('the pill does not say when the Founding Year closes')
if (!/PLAN_STORY\.rate\.replace\(/.test(body)) bad.push('/pricing still tells a reader to see /pricing')

// Monthly Business is not locked; only the Founding Year locks the price (owner 2026-12-03).
if (/locked (for as long as you stay|while you stay)/.test(read('lib/billing/founding-month.ts') + body)) bad.push('monthly Founding Business still promises a locked price')
if (/a month, locked`/.test(read('components/frequency/site/pages/create-space/create-space-studio.tsx'))) bad.push('the builder seat line still promises a locked monthly price')

if (bad.length) {
  console.error(`LIVE-3049 open:\n - ${bad.join('\n - ')}`)
  process.exit(1)
}
console.log('LIVE-3049 holds: every Founder price on /pricing stands against its regular price with what it saves, the steps line up, and the countdown is to January 31.')
