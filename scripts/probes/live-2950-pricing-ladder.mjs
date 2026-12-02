// LIVE-2950: /pricing opens on one four-step ladder (owner 2026-12-02, "This is a vibe. Build it").
// Consequences, read from source: the plan ladder is the page's first plan section, with Member, Crew,
// Business and Collective on it in that order, every price on screen, one Monthly / Yearly switch, the
// "I want to" chips, and a tab per step; the scroll-locked walk-through and its sheet are gone; the hero
// is short enough that the ladder is the first thing a visitor meets.
import { existsSync, readFileSync } from 'node:fs'

const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const bad = []
const dir = 'components/frequency/site/pages/pricing'
const body = read(`${dir}/frequency-pricing.tsx`)
const ladder = read(`${dir}/plan-ladder.tsx`)
const css = read('app/themes/frequency/site-pages-b.css')
const route = read('app/(marketing)/pricing/page.tsx')

if (!ladder) bad.push('there is no plan ladder island')
if (!/LADDER_PLANS = \['member', \.\.\.FRONT_PLANS\]/.test(body)) bad.push('the ladder does not climb Member, then Crew, Business and Collective')
if (!/<PlanLadder steps=\{ladder\}/.test(body)) bad.push('the plans section does not render the ladder')
if (!/role="tablist"/.test(ladder) || !/role="tab"/.test(ladder) || !/role="tabpanel"/.test(body)) bad.push('the steps are not a tab list with a panel each')
if (!/I want to/.test(ladder) || !/aria-pressed=\{pick === s\.id\}/.test(ladder)) bad.push('the "I want to" chips are missing')
if (!/<StepPrice view=\{view\} \/>/.test(body)) bad.push('the steps do not show the card prices')
if ((body.match(/<PlanPeriodSwitch /g) ?? []).length !== 1) bad.push('the page has more or fewer than one Monthly / Yearly switch')
if (existsSync(`${dir}/pricing-calculator.tsx`) || existsSync(`${dir}/calculator-model.ts`)) bad.push('the scroll-locked walk-through is still in the tree')
if (/PricingCalculator|calculatorModel/.test(body + route)) bad.push('the page still mounts the walk-through')
if (/\.pcx\b|\.pc-panel/.test(css)) bad.push('the walk-through sheet is still shipped')
if (!/\.pl-steps\{/.test(css) || !/\.pl\[data-pick="business"\] \.pl-panel\[data-step="business"\]/.test(css)) bad.push('the ladder sheet is missing')
if (/className="phero big"/.test(body)) bad.push('the hero still fills the screen above the ladder')

if (bad.length) {
  console.error(`LIVE-2950 fails:\n- ${bad.join('\n- ')}`)
  process.exit(1)
}
console.log('LIVE-2950 holds: /pricing opens on the four-step plan ladder with one switch, chips and a panel per step; the walk-through is gone.')
