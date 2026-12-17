#!/usr/bin/env node
// LIVE-4422 (owner 2026-12-17 01:06Z, "you're supposed to start showing monthly prices to keep from sticker shock"; card
// 01:10Z "Build the mock as shown"; 01:11Z "the Member needs a Crew upgrade path"): /pricing is monthly first. Every big
// figure is a monthly figure. The Monthly / Founding Year switch is back and the page lands on Monthly, where Business is
// $49 a month (first charge February 1, the on-page monthly checkout) with "Or $36.75 a month with the Founding Year"
// right under its button. The Founding Year reads as its price a month against the regular monthly price struck, its
// total billed once. Collective shows its Year a month at a time. The band of priced facts is gone: one quiet line of
// risk removers takes its place. The Member step offers the Crew under its button and opens the Crew card.
//
// With probe paths as arguments it is a wrapper: it runs them and passes when they fail only on lines this ruling
// retired (and the lines LIVE-4380 retired before it, which this wrapper now carries).
import { existsSync, readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

const code = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
const page = code(readFileSync('components/frequency/site/pages/pricing/frequency-pricing.tsx', 'utf8'))
const period = code(readFileSync('components/frequency/site/pages/pricing/plan-period.tsx', 'utf8'))
const css = readFileSync('app/themes/frequency/site-pages-b.css', 'utf8')
const bad = []

if (!/Free to join\. Business from <em className="fq-iri-text">\{dollarsFromCents\(yearMonthCents\)\}<\/em> a month\./.test(page)) bad.push('the hero does not lead with the monthly price')
if (!/<PlanPeriodScope initial="month">/.test(page)) bad.push('the page does not land on Monthly')
if (!/<PlanPeriodSwitch\s+note=\{`The Founding Year is[\s\S]{0,400}yearLabel="Founding Year"/.test(page) || !/yearLabel = 'Yearly'/.test(period)) bad.push('there is no Monthly / Founding Year switch while the Year sells')
if (!/price: `\$\{dollarsFromCents\(yearMonth\)\}\/mo`/.test(page) || !/regular: `\$\{dollarsFromCents\(regularMonth\)\}\/mo`/.test(page)) bad.push('the Founding Year is not a price a month against the regular monthly price')
if (!/\['Billed', `\$\{dollarsFromCents\(foundingCents\)\} once/.test(page)) bad.push('the card does not say the Year total is billed once')
if (!/view\.cta = \{ label: 'Start Business', href: foundingStartHref\('business', 'month'\) \}/.test(page) || !/First charge \$\{/.test(page)) bad.push('Monthly Business is not a real choice ($49 a month, first charge February 1)')
if (!/view\.save = `Or \$\{dollarsFromCents\(yearMonth\)\} a month with the Founding Year`/.test(page) || !/<PeriodNudge to="year" label=\{view\.save\} show="month" \/>/.test(page)) bad.push('the Business step does not offer the Founding Year under its button')
if (!/export function CrewNudge\(/.test(period) || !/\{crewFrom && <CrewNudge label=\{crewFrom\} \/>\}/.test(page)) bad.push('the Member step has no Crew upgrade path')
if (!/className="pb-assure" id="founding"/.test(page) || /pb-offer-band/.test(page) || !/\.pb-assure\{/.test(css)) bad.push('the priced band is still there, or the risk line is missing')
if (!/body=\{`Business for \$\{dollarsFromCents\(Math\.round\(FOUNDING_PRICE\.business \/ 12\)\)\} a month/.test(page)) bad.push('the closer does not lead with the monthly price')
if (!/\.phero\.pb-hero\.is-slim\{min-height:0\}/.test(css)) bad.push('the slim hero has no styles')
if (/:where\(\.pl-go>\.pb-np\)/.test(css) === false) bad.push('the step buttons can override the Non Profit and Crew switches')
if (/Beta pric(e|ing)/.test(page)) bad.push('the page says "Beta price"')

if (bad.length) {
  console.error('LIVE-4422 open:\n - ' + bad.join('\n - '))
  process.exit(1)
}

const SUPERSEDED = [
  // LIVE-4380, plans first with a band and no switch: the band and the hidden switch went with the monthly-first card.
  /there is no Founding Year band \(with #founding for the emails\)/,
  /the Monthly \/ Yearly switch shows while the Founding Year sells/,
  /the Year does not say what it comes to a month/, // the Year now IS a price a month
  /the Business step button does not claim the Founding Year/, // Monthly Business is its own choice again
  /the slim hero or the band has no styles/,
  /the \/pricing hero does not lead with the Founding Year seat button/, // LIVE-4220, retired by LIVE-4380
  /the \/pricing hero and closer do not claim a Founding Year/, // LIVE-3219, retired by LIVE-4380
  /the Business card does not sell the Founding Year in both periods/, // LIVE-4220
  /the Founding Year is not set against the regular yearly price/, // LIVE-3049: now the regular monthly price
  /the hero does not set the Founding Year against the regular year/, // LIVE-3049
  /the Collective card still has its own Monthly offer and button/, // SCAN-1639: same behavior, new shape
]
const FRAME =
  /^(\s*$|\s*at |node:|\s*\^|\}|Node\.js|AssertionError|.*fails on lines this ruling did not retire:\s*$|[A-Z]+-\d+[^:]*(FAIL|failed|failing|open|fails|FAILED)\b.*:?\s*$)/
const args = process.argv.slice(2)
if (args.length) {
  for (const a of args) {
    if (!/^scripts\/probes\/[\w.-]+\.mjs$/.test(a) || !existsSync(a)) {
      console.error(`LIVE-4422: no such probe ${a}`)
      process.exit(1)
    }
  }
  const run = spawnSync(process.execPath, args, { encoding: 'utf8' })
  if (run.status !== 0) {
    const lines = `${run.stdout}\n${run.stderr}`.split('\n').map((l) => l.replace(/^\s*[-✗•]\s*/, '').replace(/^[A-Z]+-[\w]+: /, '').trim())
    const findings = lines.filter((l) => l && !FRAME.test(l) && !/^[A-Z]+-[\w]+ (ok|holds)\b/.test(l))
    const real = findings.filter((l) => !SUPERSEDED.some((re) => re.test(l)))
    if (real.length || !findings.length) {
      console.error(`LIVE-4422: ${args.join(' ')} fails on lines this ruling did not retire:\n - ${(real.length ? real : ['(no finding printed)']).join('\n - ')}`)
      process.exit(1)
    }
  }
  console.log(run.status === 0 ? `LIVE-4422 holds, and ${args.join(' ')} passes.` : `LIVE-4422 holds, and ${args.join(' ')} fails only on lines the monthly-first ruling retired.`)
} else {
  console.log('LIVE-4422 holds: /pricing lands on Monthly, every big figure is a monthly figure, the Year is offered as a saving and the Member step offers the Crew.')
}
