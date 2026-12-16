#!/usr/bin/env node
// LIVE-4251 (owner 2026-12-16 21:31Z, screenshot of /spaces/<slug>/welcome): "This is too much. We don't need someone
// picking a theme here. Make this an easy booking page with some about info." The welcome step after paying is the
// setup-call calendar plus a short "what happens on the call" and what the Founding Year includes. No name, offer or
// theme fields, so no theme upsell there either.
//
//   node scripts/probes/live-4251-founder-welcome-booking.mjs
//       checks the new truth from source.
//   node scripts/probes/live-4251-founder-welcome-booking.mjs scripts/probes/<a>.mjs [scripts/probes/<b>.mjs ...]
//       for a row this ruling supersedes in part: checks the new truth, then runs <a> with the rest (the chain the row
//       already ran). If it fails only on lines a ruling retired (this one's, or a wrapper's below it in the chain,
//       which stopped before it could run the rest), the chain steps down one and runs <b> with the rest, and so on.
import { existsSync, readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const code = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
const bad = []
const welcome = code(read('app/(main)/spaces/[slug]/welcome/page.tsx'))
if (!welcome) bad.push('the welcome page is missing')
if (!/<WalkthroughBooking /.test(welcome)) bad.push('the welcome page does not book the setup call')
if (/FounderSetupForm|founderThemeSuggestions|ThemeUpsellSlot|WIZARD_THEMES/.test(welcome)) bad.push('the welcome page still asks for a name, an offer or a theme')
if (!/What happens on the call/.test(welcome)) bad.push('the welcome page does not say what happens on the call')
if (!/Your Founding Year/.test(welcome) || !/FOUNDING_YEAR_REFUND_LINE/.test(welcome)) bad.push('the welcome page does not say what the Founding Year includes')
if (existsSync('components/founder/founder-setup-form.tsx')) bad.push('the setup form is still in the tree')
if (/export async function saveFounderSetup/.test(read('lib/founder/pay-first-actions.ts'))) bad.push('saveFounderSetup is still exported with nothing calling it')
if (bad.length) {
  console.error('LIVE-4251 open:\n - ' + bad.join('\n - '))
  process.exit(1)
}

// Lines retired: this ruling's (the LIVE-4210 welcome-step checks), plus the ones the wrappers below already allowed,
// since a wrapper that stops on this ruling's lines never reaches its own allowance step.
const SUPERSEDED = [
  /the welcome step does not lead with booking the setup call/, // LIVE-4210 (this ruling)
  /the welcome step does not suggest looks for their kind of work/, // LIVE-4210 (this ruling)
  /the look step has no theme upsell slot/, // LIVE-4210 (this ruling)
  /the optional fields cannot be skipped/, // LIVE-4210 (this ruling)
  /a visitor with no Space is not sent to start one with the plan named/, // LIVE-2645, retired by LIVE-4210
  /a visitor with no Space loses the period/, // LIVE-3047, retired by LIVE-4210
  /the Founding price is not marked/, // LIVE-3047, retired by LIVE-4220
  /^\/pricing does not state the Founding Business$/, // LIVE-2952, retired by LIVE-4220
  /the \/pricing hero does not lead with the walkthrough/, // LIVE-3218, retired by LIVE-4220
  /the \/pricing closer does not lead with the walkthrough/, // LIVE-3218, retired by LIVE-4220
]
const FRAME =
  /^(\s*$|\s*at |node:|\s*\^|\}|Node\.js|AssertionError|.*fails on lines this ruling did not retire:\s*$|[A-Z]+-\d+[^:]*(FAIL|failed|failing|open|fails|FAILED)\b.*:?\s*$)/
const chain = process.argv.slice(2)
for (const a of chain) {
  if (!/^scripts\/probes\/[\w.-]+\.mjs$/.test(a) || !existsSync(a)) {
    console.error(`LIVE-4251: no such probe ${a}`)
    process.exit(1)
  }
}
for (let i = 0; i < chain.length; i++) {
  const run = spawnSync(process.execPath, chain.slice(i), { encoding: 'utf8' })
  if (run.status === 0) {
    console.log(`LIVE-4251 holds, and ${chain.slice(i).join(' ')} passes.`)
    process.exit(0)
  }
  const findings = `${run.stdout}\n${run.stderr}`
    .split('\n')
    .map((l) => l.replace(/^\s*[-✗•]\s*/, '').trim())
    .filter((l) => l && !FRAME.test(l) && !/^[A-Z]+-[\w]+ (ok|holds)\b/.test(l))
  const real = findings.filter((l) => !SUPERSEDED.some((re) => re.test(l)))
  if (real.length || !findings.length) {
    console.error(`LIVE-4251: ${chain.slice(i).join(' ')} fails on lines this ruling did not retire:\n - ${(real.length ? real : ['(no finding printed)']).join('\n - ')}`)
    process.exit(1)
  }
}
console.log(chain.length ? `LIVE-4251 holds, and ${chain.join(' ')} fails only on retired lines.` : 'LIVE-4251 holds: the welcome step is the setup-call calendar and a short about.')
