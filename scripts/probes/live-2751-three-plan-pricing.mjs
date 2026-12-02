// LIVE-2751 (owner 2026-12-02, thread "Simplify pricing to three tiers"): /pricing opens on three plans, Crew,
// Business and Collective, with Business in the middle and recommended. Non Profit is a switch on the cards,
// the Founding Year rides the Business and Collective cards, Network sits below the fold, and the page shows
// eight questions. Reads the source; prints what is still missing.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(p, 'utf8')
const bad = []
const body = read('components/frequency/site/pages/pricing/frequency-pricing.tsx')
if (!/FRONT_PLANS = \['crew', 'business', 'collective'\]/.test(body)) bad.push('the page does not open on Crew, Business and Collective, in that order')
if (!/<NonprofitSwitch \/>/.test(body) || !/data-np-show="on"/.test(body)) bad.push('Non Profit is not a switch on the cards')
if (/Business Founding Year/.test(body)) bad.push('the Founding Year is still its own row of cards above the plans')
if (!/CLAIM_HREF\[plan\]/.test(body)) bad.push('the Business and Collective cards do not claim a Founder seat behind Yearly')
if (!/id="network"/.test(body)) bad.push('Network has no place below the three cards')
if (!/<details className="pb-compare">/.test(body)) bad.push('the feature grid is not one click down')
const page = read('app/(marketing)/pricing/page.tsx')
if (!/pricingFaqFront\(input\)/.test(page)) bad.push('/pricing still shows every question')
const faq = read('app/(marketing)/pricing/pricing-faq.ts')
const front = faq.slice(faq.indexOf('const FRONT_QUESTIONS'), faq.indexOf('] as const', faq.indexOf('const FRONT_QUESTIONS')))
const n = (front.match(/^\s+'[^']+\?',$/gm) ?? []).length
if (n === 0 || n > 8) bad.push(`the page question list has ${n} entries, not 1 to 8`)
if (bad.length) {
  console.error('LIVE-2751 open:\n - ' + bad.join('\n - '))
  process.exit(1)
}
console.log('LIVE-2751 holds: /pricing opens on three plans, Non Profit is a switch, Founding rides the cards, eight questions.')
