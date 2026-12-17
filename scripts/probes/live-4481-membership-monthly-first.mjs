#!/usr/bin/env node
// LIVE-4481 (owner 2026-12-17 01:18Z, "This page and system needs a meaningful overhaul that mirrors the energy of the new
// pricing page"; card 01:22Z "Build the mock as shown"): /upgrade (Membership) tells the /pricing story to a signed-in
// member. Three priced cards side by side with one button each (Member or the viewer's Crew, Business, Collective), a
// Monthly / Founding Year switch that lands on Monthly, the Founding Year as a saving under Business, the Crew path on
// the Member card with an on-page Crew checkout, the comparison one click down with Vera included on Business.
//
// With probe paths as arguments it is a wrapper: it runs them and passes when they fail only on lines this ruling
// retired (/upgrade no longer mounts the older pricing box; Space billing, /offer and the limit prompts still do).
import { existsSync, readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

const code = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
const page = code(readFileSync('app/(main)/upgrade/page.tsx', 'utf8'))
const plans = code(readFileSync('components/pricing/membership-plans.tsx', 'utf8'))
const lib = code(readFileSync('lib/pricing/member-pricing.ts', 'utf8'))
const bad = []

if (!/<MembershipPlans data=\{data\} personal=\{personal\} space=\{space\} \/>/.test(page)) bad.push('/upgrade does not show the monthly-first plans')
if (!/useState<Period>\('month'\)/.test(plans) || !/founding \? 'Founding Year' : 'Yearly'/.test(plans)) bad.push('the Membership page does not land on Monthly with a Founding Year side')
if (!/perMonth: Math\.round\(yearCents \/ 12\)/.test(plans)) bad.push('the Year is not shown as a price a month')
if (!/Or \{money\(y\.perMonth\)\} a month with the/.test(plans)) bad.push('Business does not offer the Founding Year as a saving under its button')
if (!/Or join the Crew, from \{money\(from\)\} a month/.test(plans) || !/startMembershipCheckout\(picked, 'monthly'\)/.test(plans) || !/<CheckoutPanel/.test(plans)) bad.push('the Member card has no Crew path with an on-page checkout')
if (!/\/pricing\/founding\/business\?period=month/.test(plans)) bad.push('Monthly Business does not open its checkout')
if (!/<summary[^>]*>Compare every feature<\/summary>/.test(plans)) bad.push('the comparison is not one click down')
if (!/\['Vera AI', \[NONE, YES, YES, YES\]\]/.test(lib)) bad.push('the comparison still calls Vera an add-on on Business')
if (/Beta pric(e|ing)/.test(plans)) bad.push('the Membership page says "Beta price"')

if (bad.length) {
  console.error('LIVE-4481 open:\n - ' + bad.join('\n - '))
  process.exit(1)
}

const SUPERSEDED = [/\/upgrade does not mount the pricing box/]
const FRAME = /^(\s*$|\s*at |node:|\s*\^|\}|Node\.js|AssertionError|.*fails on lines this ruling did not retire:\s*$|.*probe failed:\s*$|[A-Z]+-\d+[^:]*(FAIL|failed|failing|open|fails|FAILED)\b.*:?\s*$)/
const args = process.argv.slice(2)
if (args.length) {
  for (const a of args) {
    if (!/^scripts\/probes\/[\w.-]+\.mjs$/.test(a) || !existsSync(a)) {
      console.error(`LIVE-4481: no such probe ${a}`)
      process.exit(1)
    }
  }
  const run = spawnSync(process.execPath, args, { encoding: 'utf8' })
  if (run.status !== 0) {
    const lines = `${run.stdout}\n${run.stderr}`.split('\n').map((l) => l.replace(/^\s*[-✗•]\s*/, '').replace(/^[A-Z]+-[\w]+: /, '').replace(/^app\/\(main\)\/upgrade\/page\.tsx: /, '').trim())
    const findings = lines.filter((l) => l && !FRAME.test(l) && !/^[A-Z]+-[\w]+ (ok|holds)\b/.test(l))
    const real = findings.filter((l) => !SUPERSEDED.some((re) => re.test(l)))
    if (real.length || !findings.length) {
      console.error(`LIVE-4481: ${args.join(' ')} fails on lines this ruling did not retire:\n - ${(real.length ? real : ['(no finding printed)']).join('\n - ')}`)
      process.exit(1)
    }
  }
  console.log(run.status === 0 ? `LIVE-4481 holds, and ${args.join(' ')} passes.` : `LIVE-4481 holds, and ${args.join(' ')} fails only on lines the Membership ruling retired.`)
} else {
  console.log('LIVE-4481 holds: /upgrade lands on Monthly with three priced cards, the Year as a saving, the Crew path and the comparison one click down.')
}
