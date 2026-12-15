#!/usr/bin/env node
// SCAN-1626 (owner card 2026-12-15, "Launch Your Business + free-spotlight"): each business button opens one builder
// everywhere. Every "Open your Space" goes to the operator door /spaces/new (signed out: Launch Your Business), the
// same door the niche pages, pricing and the header already used; a signed-out "Get a Free Spotlight" (/launch/start)
// opens the /free-spotlight builder instead of the in-app Spotlight step.
//
//   node scripts/probes/SCAN-1626.mjs                              checks the new truth.
//   node scripts/probes/SCAN-1626.mjs scripts/probes/<older>.mjs   for a row this ruling supersedes: checks the new
//       truth, then runs the older probe and passes only if it passes or fails solely on lines this ruling retired.
import { existsSync, readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const bad = []
const links = read('components/frequency/site/pages/shared/links.ts')
if (!/createSpace: OPERATOR_CTA_HREF,/.test(links)) bad.push('the page links still open the 5-minute Create a Space for Open your Space')
if (!/^export const OPERATOR_CTA_HREF = "\/spaces\/new";$/m.test(read('lib/site.ts'))) bad.push('OPERATOR_CTA_HREF is not /spaces/new')
if (!/export const OPEN_SPACE_DOOR = '\/spaces\/new'/.test(read('lib/frequency/site-nav.ts'))) bad.push('site-nav has no Open your Space door')
if (!/cta: \{ href: OPERATOR_DOOR, label: 'Open your Space' \}/.test(read('lib/frequency/site-pages.ts'))) bad.push('the /spaces header still opens Create a Space')
if (!/quiet=\{\{ href: OPEN_SPACE_DOOR, label: 'Or open your Space free' \}\}/.test(read('components/frequency/site/pages/funnel/frequency-for-index.tsx'))) bad.push('/for still ends on Create a Space')
if (/ROUTES\.createSpace, label: 'Open your Space'/.test(read('lib/frequency/site-nav.ts'))) bad.push('the nav still opens Create a Space for Open your Space')
const start = read('app/(main)/launch/start/route.ts')
if (!/const FREE_SPOTLIGHT_BUILDER = feature\('spotlight'\)\.href/.test(start) || !/if \(!profileId\) \{[\s\S]*?redirect\(FREE_SPOTLIGHT_BUILDER\)/.test(start))
  bad.push('a signed-out Get a Free Spotlight does not open /free-spotlight')
if (!/id: 'spotlight', name: 'Free Spotlight', href: '\/free-spotlight'/.test(read('lib/feature-builder/catalog.ts'))) bad.push('the catalog Free Spotlight is not /free-spotlight')
if (bad.length) {
  console.error('SCAN-1626 open:\n - ' + bad.join('\n - '))
  process.exit(1)
}

const SUPERSEDED = [
  /a signed-out \/launch\/start does not open the Spotlight step/, // LIVE-1969, LIVE-2262 (create-space-doors)
  /the Spaces header CTA does not open the wizard/, // LIVE-1969, LIVE-2262 (create-space-doors)
  /\/launch\/start no longer sends a signed-out visitor to the Spotlight step/, // LIVE-2324
  /a signed-out visitor is not held and sent to the step by \/launch\/start/, // LIVE-1631 (launch-spotlight)
  /\/for does not end on Founding Year pricing with free as a quiet link/, // LIVE-2806
]
const FRAME = /^(\s*$|\s*at |node:|\s*\^|\s*triggerUncaughtException|\s*generatedMessage|\s*code:|\s*actual:|\s*expected:|\s*operator:|\s*diff:|\}|Node\.js|AssertionError|[A-Z]+-\d+[^:]*(FAIL|failed|failing|open|fails|FAILED)\b.*:?\s*$|[A-Z]+-\d+: \d+ (gap|surface))/
const older = process.argv[2]
if (older) {
  if (!/^scripts\/probes\/[\w.-]+\.mjs$/.test(older) || !existsSync(older)) {
    console.error(`SCAN-1626: no such probe ${older}`)
    process.exit(1)
  }
  const run = spawnSync(process.execPath, [older], { encoding: 'utf8' })
  if (run.status !== 0) {
    const assertMsg = /AssertionError \[ERR_ASSERTION\]: (.*)$/m.exec(run.stderr)?.[1]
    const findings = `${run.stdout}\n${run.stderr}`
      .split('\n')
      .map((l) => l.replace(/^\s*[-✗•]\s*/, '').trim())
      .filter((l) => l && !FRAME.test(l) && !/^[A-Z]+-\d+ ok\b/.test(l))
    if (assertMsg) findings.push(assertMsg)
    const real = findings.filter((l) => !SUPERSEDED.some((re) => re.test(l)))
    if (real.length || !findings.length) {
      console.error(`SCAN-1626: ${older} fails on lines this ruling did not retire:\n - ${(real.length ? real : findings).join('\n - ')}`)
      process.exit(1)
    }
  }
  console.log(run.status === 0 ? `SCAN-1626 holds, and ${older} passes.` : `SCAN-1626 holds, and ${older} fails only on lines the 2026-12-15 card retired.`)
} else {
  console.log('SCAN-1626 holds: Open your Space opens one door everywhere, and a signed-out Free Spotlight opens /free-spotlight.')
}
