#!/usr/bin/env node
// LIVE-4483 (owner 2026-12-17 01:55Z on the LIVE-4480 preview: "This is sucking"; 01:56Z "I want there to be a Join Crew
// toggle in the member box, that changes it to crew pricing"; 01:56Z "The pricing boxes need to be in the hero, not the
// second section"; 01:57Z "Do a full overhaul and make it best practice"). While the Founding Year sells, /pricing opens
// on one block: a short headline, the Monthly / Founding Year switch, ONE line that is the whole Founding Year offer
// (#founding), and three cards inside the hero. Every card has the same four rows (name, one price with one line, one
// button, what you get) on a CSS subgrid so prices and buttons line up. One price per card per period: no second
// Founding Year link under a button, no "Step 1/2/3", no photo or orb behind the plans. The Member card carries a Join
// Crew switch that turns it into Crew pricing and its checkout. The buttons keep the on-page checkout (LIVE-4482).
//
// With probe paths as arguments it is a wrapper: it runs them (a chain is fine) and passes when they fail only on lines
// this ruling retired.
import { existsSync, readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

const code = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
const page = code(readFileSync('components/frequency/site/pages/pricing/frequency-pricing.tsx', 'utf8'))
const css = readFileSync('app/themes/frequency/site-pages-b.css', 'utf8')
const bad = []

const hero = page.slice(page.indexOf('{founding ? (\n        <section className="phero pb-hero is-cards"'))
if (!/<section className="phero pb-hero is-cards" data-screen-label="01 Hero">/.test(page) || !/<FoundingCards\b/.test(hero.slice(0, 4000))) bad.push('the plan cards are not inside the hero while the Founding Year sells')
if (!/<h1 className="fc-h1">Simple pricing\. Free to join\.<\/h1>/.test(hero)) bad.push('the hero headline is not short and plain')
if (!/<PlanPeriodSwitch[\s\S]{0,300}yearLabel="Founding Year"/.test(hero.slice(0, 4000))) bad.push('there is no Monthly / Founding Year switch in the hero')
if (!/<p className="fc-offer" id="founding" aria-label="The Founding Year">/.test(page)) bad.push('the Founding Year offer is not one line with #founding')
if (!/function FoundingCards\(/.test(page) || !/grid-template-rows:subgrid/.test(css) || !/\.fc-row\{display:grid;grid-template-columns:repeat\(3,/.test(css)) bad.push('the three cards do not share aligned rows')
if (!/<CrewSwitch label="Join Crew" \/>/.test(page) || !/data-crew-show="on">\s*<CrewCheckout amounts=\{crewAmounts\} \/>/.test(page)) bad.push('the Member card has no Join Crew switch that turns it into Crew pricing')
if (!/function cardFeatures\(/.test(page) || !/<CardFeatures id="business" \/>/.test(page) || !/<CardFeatures id="collective" \/>/.test(page)) bad.push('the cards do not list what you get')
if (!/Founding Year only\. \$\{cv\.deal\.year\.step\}/.test(page)) bad.push('Collective does not say it sells only the Founding Year')
if (!/<CardCta view=\{bv\} \/>/.test(page) || !/function PlanCta\(/.test(page)) bad.push('the card buttons do not open the on-page checkout')
if (/fc-card[\s\S]{0,2000}PeriodNudge/.test(page.slice(page.indexOf('function FoundingCards('), page.indexOf('function FoundingCards(') + 6000))) bad.push('a card still has a second Founding Year link under its button')

if (bad.length) {
  console.error('LIVE-4483 open:\n - ' + bad.join('\n - '))
  process.exit(1)
}

const SUPERSEDED = [
  /the hero does not lead with the monthly price/, // LIVE-4480: the hero states both prices in its line
  /the priced band is still there, or the risk line is missing/, // LIVE-4480: one offer line (.fc-offer) replaced the risk line
  /the slim hero has no styles/, // LIVE-4480: the slim hero is the cards hero now
  /the slim hero is not tightened/, // LIVE-4482
  /the hero is not slim while the Founding Year sells/, // LIVE-4380
]
const FRAME =
  /^(\s*$|\s*at |node:|\s*\^|\}|Node\.js|AssertionError|.*fails on lines this ruling did not retire:\s*$|[A-Z]+-\d+[^:]*(FAIL|failed|failing|open|fails|FAILED)\b.*:?\s*$)/
const args = process.argv.slice(2)
if (args.length) {
  for (const a of args) {
    if (!/^scripts\/probes\/[\w.-]+\.mjs$/.test(a) || !existsSync(a)) {
      console.error(`LIVE-4483: no such probe ${a}`)
      process.exit(1)
    }
  }
  const run = spawnSync(process.execPath, args, { encoding: 'utf8' })
  if (run.status !== 0) {
    const lines = `${run.stdout}\n${run.stderr}`.split('\n').map((l) => l.replace(/^\s*[-✗•]\s*/, '').replace(/^[A-Z]+-[\w]+: /, '').trim())
    const findings = lines.filter((l) => l && !FRAME.test(l) && !/^[A-Z]+-[\w]+ (ok|holds)\b/.test(l))
    const real = findings.filter((l) => !SUPERSEDED.some((re) => re.test(l)))
    if (real.length || !findings.length) {
      console.error(`LIVE-4483: ${args.join(' ')} fails on lines this ruling did not retire:\n - ${(real.length ? real : ['(no finding printed)']).join('\n - ')}`)
      process.exit(1)
    }
  }
  console.log(run.status === 0 ? `LIVE-4483 holds, and ${args.join(' ')} passes.` : `LIVE-4483 holds, and ${args.join(' ')} fails only on lines the overhaul retired.`)
} else {
  console.log('LIVE-4483 holds: the three plan cards are in the hero with aligned rows, one price each, feature lists, one Founding Year line and a Join Crew switch.')
}
