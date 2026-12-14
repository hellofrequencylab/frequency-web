#!/usr/bin/env node
// LIVE-3813 (owner 2026-12-14, ADR-2021): /pricing shows Member, Business and Collective. The Member card carries a
// "Want to join Crew?" switch that turns it into a Crew card asking how much you would like to chip in, and every
// surface that explains Crew frames it as backing the work (plus donations and tips on your Space, card 21:27Z
// "Keep them with Crew"), never as the price of a Space or a tool list.
//
//   node scripts/probes/live-3813-member-crew-switch.mjs
//       checks the new truth from source.
//   node scripts/probes/live-3813-member-crew-switch.mjs scripts/probes/<older-probe>.mjs
//       for a row this ruling supersedes: checks the new truth, then runs the older probe and passes only if it
//       passes or every line it fails on is one this ruling retired (SUPERSEDED below).
import { existsSync, readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const bad = []

// 1. The page: three cards, Member first, the Crew switch on the Member card, amounts from the catalog.
const page = read('components/frequency/site/pages/pricing/frequency-pricing.tsx')
if (!/FRONT_PLANS[^=]*= \['member', 'business', 'collective'\]/.test(page)) bad.push('the front cards are not Member, Business and Collective')
if (!/<CrewScope>/.test(page) || !/<CrewSwitch label="Want to join Crew\?/.test(page)) bad.push('the Member card has no "Want to join Crew?" switch')
if (!/\{ id: 'free', label: 'Member' \}/.test(page)) bad.push('the comparison table does not open on a Member column')
if (/Every tool to lead your own Space/.test(page)) bad.push('the Crew card still lists Space tools')
const period = read('components/frequency/site/pages/pricing/plan-period.tsx')
if (!/export function CrewSwitch/.test(period) || !/role="switch"/.test(period) || !/className="sw /.test(period))
  bad.push('CrewSwitch is missing, is not a role=switch, or lacks the sw class')
const route = read('app/(marketing)/pricing/page.tsx')
if (!/crewAmounts=\{/.test(route) || !/pwyw\.presetCents/.test(route)) bad.push('/pricing does not pass the catalog Crew amounts')
if (!/data-crew/.test(read('app/themes/frequency/site-pages-b.css'))) bad.push('the kit CSS has no data-crew show/hide')

// 2. Every explanation of Crew reads as backing the work.
const faq = read('app/(marketing)/pricing/pricing-faq.ts')
if (!/PLAN_STORY\.crewSupport/.test(faq)) bad.push('the "What does Crew get me?" answer does not read PLAN_STORY.crewSupport')
if (!/q: 'Do I need Crew to open a Space\?',\n\s+a: `No\./.test(faq)) bad.push('the FAQ does not answer No to "Do I need Crew to open a Space?"')
if (/Crew runs your own Space/.test(read('app/(main)/upgrade/page.tsx'))) bad.push('/upgrade still says Crew runs your own Space')
const box = read('lib/pricing/member-pricing.ts')
if (/'Every leadership tool: CRM/.test(box)) bad.push('the member pricing box still sells Crew as Space tools')
if (/Run your own Space, at a price you pick/.test(read('lib/pricing/pricing-grid.ts'))) bad.push('the Crew offering tagline still sells running a Space')
if (/Every leadership and management tool on your own Space/.test(read('content/help/membership/crew.md'))) bad.push('the Crew help article still sells Crew as Space tools')
const help = read('content/help/spaces/plans-and-pricing.md')
if (!/\*\*Member\*\*, \*\*Business\*\* and \*\*Collective\*\*/.test(help)) bad.push('the plans help article does not name Member, Business and Collective')
if (!/ADR-2021/.test(read('docs/NAMING.md'))) bad.push('docs/NAMING.md does not carry the ADR-2021 amendment')

if (bad.length) {
  console.error('LIVE-3813 open:\n - ' + bad.join('\n - '))
  process.exit(1)
}

// 3. A superseded row: run its probe and allow only the lines this ruling retired.
const SUPERSEDED = [
  /the page does not open on Crew, Business and Collective, in that order/, // LIVE-2751
  /the Crew rung does not list the leadership tools/, // LIVE-2754
  /the ladder still walks a Free Space step/, // LIVE-2754 (the Member step is the free door now)
  /the first \/pricing answer does not name the three plans/, // LIVE-2754
  /the FAQ does not say the Spaces open today and claimed Spaces stay free/, // LIVE-2754 (every Space is free now)
  /the Crew card does not name the leadership tools/, // LIVE-2754
  /what-crew-keeps-free\.md: the what-do-I-get answer does not name the Space tools/, // LIVE-2906
  /membership\/crew\.md: Crew does not name the Space tools and the rollout/, // LIVE-2906 (Crew backs the work, LIVE-3814)
  /teaching-across-studios\.md: still promises a free Space/, // LIVE-2906
  /the ladder does not climb Member, then Crew, Business and Collective/, // LIVE-2950
  /the comparison table has no Crew column of its own/, // LIVE-3601
  /the plans section does not say every paid plan has every tool/, // LIVE-3672 (it reads everyToolFree)
  /the pricing FAQ does not read PLAN_STORY\.everyTool/, // LIVE-3672 (it reads everyToolFree)
]
const FRAME = /^(\s*$|\s*at |node:|\s*\^|\}|Node\.js|AssertionError|[A-Z]+-\d+[^:]*(FAIL|failed|failing|open|fails|FAILED)\b.*:?\s*$|[A-Z]+-\d+: \d+ (gap|surface)[^:]*:?\s*$)/
const older = process.argv[2]
if (older) {
  if (!/^scripts\/probes\/[\w.-]+\.mjs$/.test(older) || !existsSync(older)) {
    console.error(`LIVE-3813: no such probe ${older}`)
    process.exit(1)
  }
  const run = spawnSync(process.execPath, [older], { encoding: 'utf8' })
  if (run.status !== 0) {
    const findings = `${run.stdout}\n${run.stderr}`
      .split('\n')
      .map((l) => l.replace(/^\s*[-✗•]\s*/, '').trim())
      .filter((l) => l && !FRAME.test(l) && !/^[A-Z]+-\d+ ok\b/.test(l))
    const real = findings.filter((l) => !SUPERSEDED.some((re) => re.test(l)))
    if (real.length || findings.length === 0) {
      console.error(`LIVE-3813: ${older} fails on lines this ruling did not retire:\n - ${(real.length ? real : ['(no finding printed)']).join('\n - ')}`)
      process.exit(1)
    }
  }
  console.log(run.status === 0 ? `LIVE-3813 holds, and ${older} passes.` : `LIVE-3813 holds, and ${older} fails only on lines the 2026-12-14 ruling retired.`)
} else {
  console.log('LIVE-3813 holds: /pricing shows Member, Business and Collective, the Member card flips to Crew, and Crew reads as backing the work.')
}
