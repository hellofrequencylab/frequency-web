#!/usr/bin/env node
// LIVE-4484 (owner 2026-12-17 02:21Z on the LIVE-4483 preview: "This got a little better, but it still feels really
// clunky"; 02:22Z "a Member Free box above the two business option ... a two wide Member sign up box with a Join Crew
// Button. Then the two business and collective options under that"; 02:23Z "Make the Become a Member Free box slim with
// a Join Crew toggle / dropdown. When someone clicks that, it presents the Crew option, and encourages people to be a
// part of the cause"). While the Founding Year sells, the hero holds: the headline, the switch, one offer line, a slim
// full-width Member bar (Free, Join free, Join the Crew), a Crew panel that opens under it (why it matters, what you get,
// pick an amount, pay here), and the two paid cards side by side. The five jobs and the Network section that only
// repeated the plans stay off the page, and the feature table and add-ons sit one click down without their big headings.
//
// With probe paths as arguments it is a wrapper: it runs them (a chain is fine) and passes when they fail only on lines
// this ruling retired.
import { existsSync, readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

const code = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
const page = code(readFileSync('components/frequency/site/pages/pricing/frequency-pricing.tsx', 'utf8'))
const period = code(readFileSync('components/frequency/site/pages/pricing/plan-period.tsx', 'utf8'))
const addons = code(readFileSync('components/frequency/site/pages/pricing/pricing-addons.tsx', 'utf8'))
const css = readFileSync('app/themes/frequency/site-pages-b.css', 'utf8')
const bad = []

const fc = page.slice(page.indexOf('function FoundingCards('), page.indexOf('function PlanCta('))
if (!/<section className="fc-member" aria-label="Member">/.test(fc) || !/Member <span className="fc-free">Free<\/span>/.test(fc)) bad.push('Member is not a slim bar of its own above the paid plans')
if (fc.indexOf('className="fc-member"') > fc.indexOf('className="fc-row"')) bad.push('the Member bar is not above the paid plans')
if (!/<CrewToggle label="Join the Crew" controls="fc-crew" \/>/.test(fc) || !/export function CrewToggle\(/.test(period) || !/aria-expanded=\{ctx\.on\}/.test(period)) bad.push('the Member bar has no Join the Crew button that opens the Crew panel')
if (!/data-crew-show="on">\s*<div className="fc-crew" id="fc-crew">[\s\S]*Be part of the cause\.[\s\S]*<CrewCheckout amounts=\{crewAmounts\} \/>/.test(fc)) bad.push('the Crew panel does not invite people into the cause and take payment right there')
if ((fc.match(/<article className="fc-card/g) ?? []).length !== 2) bad.push('there are not exactly two paid cards under the Member bar')
if (!/\.fc-row\{display:grid;grid-template-columns:repeat\(2,/.test(css) || !/grid-template-rows:subgrid/.test(css)) bad.push('the two paid cards do not share aligned rows')
if (/fc-flag/.test(fc)) bad.push('a card still carries a flag')
if (!/\{!founding && \(\s*<section className="sec pb-sec pb-photo" id="plans"/.test(page)) bad.push('the five jobs still repeat the plans while the Founding Year sells')
if (!/\{network && !founding && \(/.test(page)) bad.push('the Network section still shows while the Founding Year sells')
if (!/quiet=\{Boolean\(founding\)\}/.test(page) || !/quiet \? 'sec pb-sec is-quiet'/.test(addons) || !/\.pb-sec\.is-quiet \.sh,/.test(css)) bad.push('the feature table and add-ons still carry big headings under the plans')

if (bad.length) {
  console.error('LIVE-4484 open:\n - ' + bad.join('\n - '))
  process.exit(1)
}

const SUPERSEDED = [
  /the three cards do not share aligned rows/, // LIVE-4483: two paid cards now, Member is the bar above them
  /the Member card has no Join Crew switch that turns it into Crew pricing/, // LIVE-4483: the bar's Join the Crew button opens the Crew panel
]
const FRAME =
  /^(\s*$|\s*at |node:|\s*\^|\}|Node\.js|AssertionError|.*fails on lines this ruling did not retire:\s*$|[A-Z]+-\d+[^:]*(FAIL|failed|failing|open|fails|FAILED)\b.*:?\s*$)/
const args = process.argv.slice(2)
if (args.length) {
  for (const a of args) {
    if (!/^scripts\/probes\/[\w.-]+\.mjs$/.test(a) || !existsSync(a)) {
      console.error(`LIVE-4484: no such probe ${a}`)
      process.exit(1)
    }
  }
  const run = spawnSync(process.execPath, args, { encoding: 'utf8' })
  if (run.status !== 0) {
    const lines = `${run.stdout}\n${run.stderr}`.split('\n').map((l) => l.replace(/^\s*[-✗•]\s*/, '').replace(/^[A-Z]+-[\w]+: /, '').trim())
    const findings = lines.filter((l) => l && !FRAME.test(l) && !/^[A-Z]+-[\w]+ (ok|holds)\b/.test(l))
    const real = findings.filter((l) => !SUPERSEDED.some((re) => re.test(l)))
    if (real.length || !findings.length) {
      console.error(`LIVE-4484: ${args.join(' ')} fails on lines this ruling did not retire:\n - ${(real.length ? real : ['(no finding printed)']).join('\n - ')}`)
      process.exit(1)
    }
  }
  console.log(run.status === 0 ? `LIVE-4484 holds, and ${args.join(' ')} passes.` : `LIVE-4484 holds, and ${args.join(' ')} fails only on lines the simplification retired.`)
} else {
  console.log('LIVE-4484 holds: a slim Member bar with a Join the Crew panel sits above two aligned paid cards, and nothing below repeats the plans.')
}
