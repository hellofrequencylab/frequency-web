#!/usr/bin/env node
// LIVE-4361 (owner 2026-12-16 22:55Z on the new /pricing Crew card: "This needs clarification + this is monthly
// only"): the /pricing Crew card sells Crew monthly only. No Once choice, the step and card say "a month", and the
// card says plainly that Crew is a monthly thank you. Replaces the 12-14 "once or monthly" card on /pricing
// (/upgrade keeps its one-time gift, LIVE-3814, until the owner says otherwise).
//
//   node scripts/probes/LIVE-4361.mjs
//       checks the new truth from source.
//   node scripts/probes/LIVE-4361.mjs scripts/probes/LIVE-4360.mjs
//       for LIVE-4360: checks the new truth, then runs LIVE-4360 and passes only if every line it fails on is one
//       this ruling retired (SUPERSEDED below).
import { existsSync, readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*\/\/.*$/gm, ' ')
const bad = []

const island = strip(read('components/frequency/site/pages/pricing/crew-checkout.tsx'))
if (!/startMembershipCheckout\(amount, 'monthly'\)/.test(island)) bad.push('the /pricing Crew card does not start a monthly Crew join')
if (/'once'|>\s*Once\s*</.test(island)) bad.push('the /pricing Crew card still offers Once')
if (!/Join the Crew, \$\{money\(cents\)\} a month/.test(island)) bad.push('the Crew button does not say the monthly amount')
if (!/startMembershipCheckout\(was\?\.cents \?\? cents, 'monthly', \{ forceHosted: true \}\)/.test(island)) bad.push('the hosted fallback is not the same monthly join')
const page = read('components/frequency/site/pages/pricing/frequency-pricing.tsx')
if (/Once or monthly/.test(page)) bad.push('the Member step still says "Once or monthly"')
if (!/A monthly thank you that backs the work/.test(page)) bad.push('the Crew card does not say plainly that Crew is a monthly thank you')
if (/\*\*Once\*\*/.test(read('content/help/membership/crew.md'))) bad.push('the Crew help article still offers Once')

if (bad.length) {
  console.error('LIVE-4361 open:\n - ' + bad.join('\n - '))
  process.exit(1)
}

const SUPERSEDED = [/the Crew checkout does not start the Crew session \(monthly or once\)/]
const FRAME = /^(\s*$|[A-Z]+-\d+ open:\s*$)/
const older = process.argv[2]
if (older) {
  if (!/^scripts\/probes\/[\w.-]+\.mjs$/.test(older) || !existsSync(older)) {
    console.error(`LIVE-4361: no such probe ${older}`)
    process.exit(1)
  }
  const run = spawnSync(process.execPath, [older], { encoding: 'utf8' })
  if (run.status !== 0) {
    const findings = `${run.stdout}\n${run.stderr}`
      .split('\n')
      .map((l) => l.replace(/^\s*-\s*/, '').trim())
      .filter((l) => l && !FRAME.test(l))
    const real = findings.filter((l) => !SUPERSEDED.some((re) => re.test(l)))
    if (real.length || findings.length === 0) {
      console.error(`LIVE-4361: ${older} fails on lines this ruling did not retire:\n - ${(real.length ? real : ['(no finding printed)']).join('\n - ')}`)
      process.exit(1)
    }
  }
}
console.log('LIVE-4361 holds: the /pricing Crew card is monthly only and says what Crew is.')
