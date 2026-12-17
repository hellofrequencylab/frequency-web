#!/usr/bin/env node
// LIVE-4380 (owner card 2026-12-16 23:47Z, "Plans first, offer band, no switch"): while the Founding Year sells, /pricing
// opens on the three plans. The hero is a slim header (countdown, one line, no buttons); every plan step carries its own
// button; the Founding Year's facts stand in a band right under the steps; the Monthly / Yearly switch is hidden (Business
// and Collective sell only the Year in both periods) and comes back by itself when the offer closes; the Year shows what
// it comes to a month; on a phone the recommended Business step comes first.
//
// With probe paths as arguments it is a wrapper: it runs them and passes when they fail only on lines this ruling
// retired (the hero seat button moved onto the Business step).
import { existsSync, readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

const code = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
const page = code(readFileSync('components/frequency/site/pages/pricing/frequency-pricing.tsx', 'utf8'))
const ladder = code(readFileSync('components/frequency/site/pages/pricing/plan-ladder.tsx', 'utf8'))
const css = readFileSync('app/themes/frequency/site-pages-b.css', 'utf8')
const bad = []

if (!/className=\{founding \? 'phero pb-hero is-slim' : 'phero pb-hero'\}/.test(page)) bad.push('the hero is not slim while the Founding Year sells')
const ctas = page.indexOf('<div className="ctas">')
if (ctas < 0 || !/\{!founding && \(\s*$/m.test(page.slice(ctas - 40, ctas))) bad.push('the hero still shows buttons above the plans while the Founding Year sells')
if (/<ul className="pb-hero-facts"[\s\S]{0,40}id="founding"/.test(page.slice(0, page.indexOf('const offerBand')))) bad.push('the Founding Year facts still sit in the hero')
if (!/const offerBand =[\s\S]*?className="pb-offer-band"[\s\S]*?id="founding"/.test(page)) bad.push('there is no Founding Year band (with #founding for the emails)')
if (!/<PlanLadder steps=\{ladder\} initial=\{opensOn\} between=\{offerBand\}>/.test(page)) bad.push('the Founding Year band does not stand between the steps and the open card')
if (!/\{between\}\s*<div className="pl-detail"/.test(ladder)) bad.push('the ladder does not render the band before the open card')
if (!/\{s\.go && <div className="pl-go">\{s\.go\}<\/div>\}/.test(ladder) || !/go: goNode/.test(page)) bad.push('the plan steps have no button of their own')
if (!/data-np-show="on">\s*\{go\(cardView\(nonprofit/.test(page)) bad.push('the Business step button does not follow the Non Profit switch')
if (!/\{!founding && \(\s*<div className=\"pl-ctl\">\s*<PlanPeriodSwitch note=\{yearlyNote\} badge=\{yearlyBadge\} \/>/.test(page)) bad.push('the Monthly / Yearly switch shows while the Founding Year sells')
if (!/perMonth: `That is \$\{dollarsFromCents\(Math\.round\(foundingCents \/ 12\)\)\} a month/.test(page) || !/className="pl-month"/.test(page)) bad.push('the Year does not say what it comes to a month')
if (!/view\.cta = view\.ctaYear/.test(page)) bad.push('the Business step button does not claim the Founding Year')
if (!/primary=\{\{ href: CLAIM_HREF\.business, label: 'Claim a Founding Year seat' \}\}/.test(page)) bad.push('the closer no longer claims a Founding Year seat')
if (!/@media \(max-width:760px\)\{[^@]*\.pl-cell\[data-step="business"\]\{order:-1\}/.test(css)) bad.push('on a phone the Business step does not come first')
if (!/\.phero\.pb-hero\.is-slim\{min-height:0\}/.test(css) || !/\.pb-offer-band\{/.test(css)) bad.push('the slim hero or the band has no styles')
if (/Beta pric(e|ing)/.test(page)) bad.push('the page says "Beta price"')

if (bad.length) {
  console.error('LIVE-4380 open:\n - ' + bad.join('\n - '))
  process.exit(1)
}

const SUPERSEDED = [
  /the \/pricing hero does not lead with the Founding Year seat button/, // LIVE-4220
  /the \/pricing hero and closer do not claim a Founding Year/, // LIVE-3219
]
const FRAME =
  /^(\s*$|\s*at |node:|\s*\^|\}|Node\.js|AssertionError|.*fails on lines this ruling did not retire:\s*$|[A-Z]+-\d+[^:]*(FAIL|failed|failing|open|fails|FAILED)\b.*:?\s*$)/
const args = process.argv.slice(2)
if (args.length) {
  for (const a of args) {
    if (!/^scripts\/probes\/[\w.-]+\.mjs$/.test(a) || !existsSync(a)) {
      console.error(`LIVE-4380: no such probe ${a}`)
      process.exit(1)
    }
  }
  const run = spawnSync(process.execPath, args, { encoding: 'utf8' })
  if (run.status !== 0) {
    const lines = `${run.stdout}\n${run.stderr}`.split('\n').map((l) => l.replace(/^\s*[-✗•]\s*/, '').replace(/^[A-Z]+-[\w]+: /, '').trim())
    const findings = lines.filter((l) => l && !FRAME.test(l) && !/^[A-Z]+-[\w]+ (ok|holds)\b/.test(l))
    const real = findings.filter((l) => !SUPERSEDED.some((re) => re.test(l)))
    if (real.length || !findings.length) {
      console.error(`LIVE-4380: ${args.join(' ')} fails on lines this ruling did not retire:\n - ${(real.length ? real : ['(no finding printed)']).join('\n - ')}`)
      process.exit(1)
    }
  }
  console.log(run.status === 0 ? `LIVE-4380 holds, and ${args.join(' ')} passes.` : `LIVE-4380 holds, and ${args.join(' ')} fails only on lines the plans-first ruling retired.`)
} else {
  console.log('LIVE-4380 holds: /pricing opens on the three plans with a button each, the Founding Year band under them, and no Monthly / Yearly switch while the Year sells.')
}
