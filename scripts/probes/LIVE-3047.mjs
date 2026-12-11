// LIVE-3047 (owner 2026-12-03): /pricing opens on Monthly with a yearly prompt on each card, the plan cards say
// what you get in short bullets, the Creator Beta price is marked, a signed-out "Claim a Founding Business seat"
// keeps Monthly all the way to the billing page, and the walkthrough is offered as 15 minutes.
import { readFileSync } from 'node:fs'

const read = (f) => readFileSync(f, 'utf8')
const bad = []
const page = read('components/frequency/site/pages/pricing/frequency-pricing.tsx')
if (!page.includes('<PlanPeriodScope initial="month">')) bad.push('/pricing does not open on Monthly')
if (!page.includes('PeriodNudge') || !page.includes("'Pay yearly for your Founding Year'")) bad.push('the cards carry no yearly prompt')
// Owner card 2026-12-11 "One name: Founding Year": the offer tags name the Founding Year and Business free until
// February 1, never "Creator Beta offer" or "Founding Business". The outcome (the offer price is marked) is unchanged.
if (!page.includes("tag: 'Business, free until February 1'") || !page.includes('Founding Year · closes')) bad.push('the Founding price is not marked')
if (!page.includes('className="pk-pts"')) bad.push('the cards have no short bullet list')
if (!/`\/spaces\/new\?plan=\$\{plan\}&period=\$\{period\}`/.test(read('lib/pricing/founding-links.ts'))) bad.push('a visitor with no Space loses the period')
if (!read('lib/create-space/plan-intent.ts').includes('export function decodePlanIntent')) bad.push('the plan intent cannot carry a period')
if (!read('lib/spaces/provision.ts').includes('planPeriod')) bad.push('the new Space does not keep the period')
if (!read('components/frequency/site/pages/create-space/create-space-claim.tsx').includes('encodePlanIntent(a.plan, a.period)')) bad.push('the builder hand-over drops the period')
if (!read('lib/events/creator-call.ts').includes("'Book a free 15-minute walkthrough'")) bad.push('the walkthrough label is not 15 minutes')

if (bad.length) {
  console.error(`LIVE-3047 open:\n - ${bad.join('\n - ')}`)
  process.exit(1)
}
console.log('LIVE-3047 holds: /pricing opens on Monthly with yearly prompts and marked beta pricing, and the Founding Business claim keeps Monthly.')
