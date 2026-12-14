#!/usr/bin/env node
// LIVE-3812 (owner ruling 2026-12-14, card "Support only, Spaces stay free"): Crew is a way to back the work, never
// the price of opening a Space. Members open a Space free, before and after the beta; the "a new Space needs Crew
// after the beta" rule (LIVE-2902) sits behind its own switch, NEW_SPACE_NEEDS_CREW, blank by default; and every live
// surface reads the free-Space story (PLAN_STORY.spineFree / linesFree / ladderFree / everyToolFree / spaceFree).
//
// Two ways to run it:
//   node scripts/probes/live-3812-spaces-stay-free.mjs
//       checks the new truth from source.
//   node scripts/probes/live-3812-spaces-stay-free.mjs scripts/probes/<older-probe>.mjs
//       for a row this ruling supersedes: checks the new truth, then runs the older probe and passes only if it
//       passes or every line it fails on is one this ruling retired (SUPERSEDED below). Every other check in the
//       older probe still binds.
import { existsSync, readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const bad = []

// 1. The rule is off by default and has its own switch.
const billed = read('lib/pricing/billed-crew.ts')
if (!/export const NEW_SPACE_NEEDS_CREW_FLAG = 'NEW_SPACE_NEEDS_CREW'/.test(billed) || !/return envFlag\(NEW_SPACE_NEEDS_CREW_FLAG\)/.test(billed))
  bad.push('there is no NEW_SPACE_NEEDS_CREW envFlag switch in lib/pricing/billed-crew.ts')
const prov = read('lib/spaces/provision.ts')
if (!/newSpaceNeedsCrew\(\{ flagOn: newSpaceCrewRuleOn\(\), now: new Date\(\), betaEndsAt: BETA_CREW_PAYS_UNTIL \}\)/.test(prov))
  bad.push('createSpace still asks the new-Space Crew rule with CREW_SPACE_TOOLS instead of its own switch')
if (!/^NEW_SPACE_NEEDS_CREW=$/m.test(read('.env.example'))) bad.push('.env.example does not list NEW_SPACE_NEEDS_CREW blank')
if (!/NEW_SPACE_NEEDS_CREW/.test(read('docs/RUNBOOKS.md'))) bad.push('docs/RUNBOOKS.md has no gate for NEW_SPACE_NEEDS_CREW')

// 2. The lines every door reads say a Space is free, beta or not.
const dates = read('lib/core/launch-dates.ts')
if (!/return 'Always free'/.test(dates)) bad.push('newSpacePlanLine does not say a Space is always free')
if (!/return 'Open a Space free\. Business is there when you start selling\.'/.test(dates)) bad.push('openSpaceLine does not say a Space opens free')
if (/Open a Space with Crew|'Comes with Crew'/.test(dates)) bad.push('launch-dates.ts still names Crew as the price of a Space')

// 3. The free-Space story exists, and live surfaces read it.
const story = read('lib/pricing/plan-story.ts')
for (const key of ['spineFree', 'linesFree', 'ladderFree', 'everyToolFree', 'spaceFree', 'crewSupport'])
  if (!new RegExp(`\\n  ${key}:`).test(story)) bad.push(`PLAN_STORY.${key} is missing`)
const reads = [
  ['lib/site.ts', 'PLAN_STORY.linesFree'],
  ['app/llms.txt/route.ts', 'PLAN_STORY.spaceFree'],
  ['app/llms-full.txt/route.ts', 'PLAN_STORY.spaceFree'],
  ['components/frequency/site/pages/spaces/frequency-spaces.tsx', 'PLAN_STORY.spaceFree'],
  ['lib/marketing/operator-emails.ts', 'PLAN_STORY.spaceFree'],
  ['lib/marketing/funnel-config.ts', 'PLAN_STORY.spaceFree'],
  ['lib/pricing/pricing-page.ts', 'PLAN_STORY.everyToolFree'],
]
for (const [f, k] of reads) if (!read(f).includes(k)) bad.push(`${f} does not read ${k}`)
const live = [
  'lib/marketing/funnel-config.ts',
  'lib/onboarding/vera-welcome.ts',
  'lib/seo/frequency-pages.ts',
  'lib/marketing/comparisons.ts',
  'components/frequency/site/pages/themes/frequency-theme-kit.tsx',
  'components/frequency/site/pages/feature-builder/launch-your-website.tsx',
  'components/frequency/site/pages/feature-builder/email-marketing.tsx',
]
for (const f of live)
  if (/A Space comes with Crew|[Cc]omes with Crew\.'|runs on Crew|Crew runs your page|Email comes with Crew|website comes with Crew/.test(read(f)))
    bad.push(`${f} still names Crew as the price of a Space`)

if (bad.length) {
  console.error('LIVE-3812 open:\n - ' + bad.join('\n - '))
  process.exit(1)
}

// 4. A superseded row: run its probe and allow only the lines this ruling retired.
const SUPERSEDED = [
  /llms-full reads the three lines, not a typed copy/, // LIVE-2403
  /the Crew line is gone/, // EMAIL-096
  /createSpace does not ask newSpaceNeedsCrew with CREW_SPACE_TOOLS and BETA_CREW_PAYS_UNTIL/, // LIVE-2902
  /openSpaceLine does not say a Space opened during the beta stays free/, // LIVE-2903
  /a \/for door still says hosting is free or offers a free Space/, // LIVE-2903
  /the \/spaces cost answer does not read PLAN_STORY\.crewSpace/, // LIVE-2903
  /lib\/onboarding\/vera-welcome\.ts: Vera does not read the beta end date/, // LIVE-2904
  /the answer-engine summary does not say every paid plan has every tool, Vera included/, // LIVE-3682
  /app\/llms(-full)?\.txt\/route\.ts does not read PLAN_STORY\.paid/, // LIVE-253
  /door copy no longer uses PLAN_STORY\.crewSpace/, // LIVE-1139
  /the day 1 email no longer states the Crew line from PLAN_STORY\.crewSpace/, // LIVE-1141
]
// Lines that only frame a failure (a header, a count, a stack), never a finding of their own.
const FRAME = /^(\s*$|\s*at |node:|\s*\^|\s*triggerUncaughtException|\s*generatedMessage|\s*code:|\s*actual:|\s*expected:|\s*operator:|\s*diff:|\}|Node\.js|AssertionError|[A-Z]+-\d+[^:]*(FAIL|failed|failing|open|fails|FAILED)\b.*:?\s*$|[A-Z]+-\d+: \d+ (gap|surface))/
const older = process.argv[2]
if (older) {
  if (!/^scripts\/probes\/[\w.-]+\.mjs$/.test(older) || !existsSync(older)) {
    console.error(`LIVE-3812: no such probe ${older}`)
    process.exit(1)
  }
  const run = spawnSync(process.execPath, [older], { encoding: 'utf8' })
  if (run.status !== 0) {
    const lines = `${run.stdout}\n${run.stderr}`.split('\n').map((l) => l.replace(/^\s*[-✗•]\s*/, '').trim())
    const assertMsg = /AssertionError \[ERR_ASSERTION\]: (.*)$/m.exec(run.stderr)?.[1]
    const findings = lines.filter((l) => l && !FRAME.test(l) && !/^[A-Z]+-\d+ ok\b/.test(l))
    if (assertMsg) findings.push(assertMsg)
    const live2 = findings.filter((l) => !SUPERSEDED.some((re) => re.test(l)))
    // An assertion's message is the finding; the framing around it is not.
    const real = assertMsg ? live2.filter((l) => l !== assertMsg || !SUPERSEDED.some((re) => re.test(l))) : live2
    if (real.length || !findings.some((l) => SUPERSEDED.some((re) => re.test(l)))) {
      console.error(`LIVE-3812: ${older} fails on lines this ruling did not retire:\n - ${(real.length ? real : findings).join('\n - ')}`)
      process.exit(1)
    }
  }
  console.log(
    run.status === 0
      ? `LIVE-3812 holds, and ${older} passes.`
      : `LIVE-3812 holds, and ${older} fails only on lines the 2026-12-14 ruling retired.`,
  )
} else {
  console.log('LIVE-3812 holds: a new Space is free beta or not, the Crew rule has its own switch (off), and live surfaces read the free-Space story.')
}
