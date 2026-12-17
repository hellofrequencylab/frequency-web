#!/usr/bin/env node
// LIVE-4485 (owner 2026-12-17 02:41Z on the LIVE-4484 preview: "The Member Box is the core feature and needs to be
// pronounced. Join FREE and Join the Crew for buttons. Each button drops down into the info box they fill in to create
// their membership. All on one page."). While the Founding Year sells, the Member box above the paid cards is the loudest
// block on /pricing: a kicker, a big "Become a Member. Free." title, one line on what members get, and two equal
// buttons. Join FREE opens the join form in the box (Google, or name and email; the same park, lead and sign-in link
// /join uses, landing on /join/complete). Join the Crew opens the Crew panel in the box (why it matters, what you get,
// the amounts and the on-page Crew checkout). Opening one closes the other. No page change.
//
// With probe paths as arguments it is a wrapper: it runs them (a chain is fine) and passes when they fail only on lines
// this ruling retired.
import { existsSync, readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

const code = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
const page = code(readFileSync('components/frequency/site/pages/pricing/frequency-pricing.tsx', 'utf8'))
const join = code(readFileSync('components/frequency/site/pages/pricing/member-join.tsx', 'utf8'))
const css = readFileSync('app/themes/frequency/site-pages-b.css', 'utf8')
const bad = []

const fc = page.slice(page.indexOf('function FoundingCards('), page.indexOf('function PlanCta('))
if (!/<section className="fc-member" aria-labelledby="fc-member-title">/.test(fc) || !/Become a Member\. <span className="fq-iri-text">Free\.<\/span>/.test(fc)) bad.push('the Member box is not the pronounced "Become a Member. Free." block')
if (fc.indexOf('className="fc-member"') < 0 || fc.indexOf('className="fc-member"') > fc.indexOf('className="fc-row"')) bad.push('the Member box is not above the paid plans')
if (!/<MemberDoors\b/.test(fc) || !/>\s*Join FREE\s*</.test(join) || !/>\s*Join the Crew\s*</.test(join) || (join.match(/aria-expanded=/g) ?? []).length < 2) bad.push('the Member box has no Join FREE and Join the Crew buttons that open in place')
if (!/id="fc-join-free"[\s\S]{0,400}<MemberJoin \/>/.test(join)) bad.push('Join FREE does not open the join form in the box')
if (!/sendSignupLink\(fd\)/.test(join) || !/stashPendingInduction\(/.test(join) || !/captureLead\(/.test(join) || !/'\/join\/complete'/.test(join) || !/signInWithGoogle/.test(join)) bad.push('the in-box join is not the same join /join runs')
if (!/Be part of the cause\.[\s\S]*<CrewCheckout amounts=\{crewAmounts\} \/>/.test(fc) || !/id="fc-crew"/.test(join)) bad.push('Join the Crew does not open the Crew panel with its checkout in the box')
if (!/crewReturnFromSearch\(window\.location\.search\)\) scope\?\.setOn\(true\)/.test(join)) bad.push('a Crew sign-in round trip does not reopen the Crew panel')
if (!/\.fc-doors\{display:grid;grid-template-columns:repeat\(2,/.test(css) || !/\.fc-mtitle\{/.test(css)) bad.push('the two doors are not equal and the title is not large')

if (bad.length) {
  console.error('LIVE-4485 open:\n - ' + bad.join('\n - '))
  process.exit(1)
}

const SUPERSEDED = [
  /Member is not a slim bar of its own above the paid plans/, // LIVE-4484: the Member box is pronounced now, not a slim bar
  /the Member bar has no Join the Crew button that opens the Crew panel/, // LIVE-4484: MemberDoors replaced CrewToggle
  /the Crew panel does not invite people into the cause and take payment right there/, // LIVE-4484: the panel moved into MemberDoors
]
const FRAME =
  /^(\s*$|\s*at |node:|\s*\^|\}|Node\.js|AssertionError|.*fails on lines this ruling did not retire:\s*$|[A-Z]+-\d+[^:]*(FAIL|failed|failing|open|fails|FAILED)\b.*:?\s*$)/
const args = process.argv.slice(2)
if (args.length) {
  for (const a of args) {
    if (!/^scripts\/probes\/[\w.-]+\.mjs$/.test(a) || !existsSync(a)) {
      console.error(`LIVE-4485: no such probe ${a}`)
      process.exit(1)
    }
  }
  const run = spawnSync(process.execPath, args, { encoding: 'utf8' })
  if (run.status !== 0) {
    const lines = `${run.stdout}\n${run.stderr}`.split('\n').map((l) => l.replace(/^\s*[-✗•]\s*/, '').replace(/^[A-Z]+-[\w]+: /, '').trim())
    const findings = lines.filter((l) => l && !FRAME.test(l) && !/^[A-Z]+-[\w]+ (ok|holds)\b/.test(l))
    const real = findings.filter((l) => !SUPERSEDED.some((re) => re.test(l)))
    if (real.length || !findings.length) {
      console.error(`LIVE-4485: ${args.join(' ')} fails on lines this ruling did not retire:\n - ${(real.length ? real : ['(no finding printed)']).join('\n - ')}`)
      process.exit(1)
    }
  }
  console.log(run.status === 0 ? `LIVE-4485 holds, and ${args.join(' ')} passes.` : `LIVE-4485 holds, and ${args.join(' ')} fails only on lines the Member box retired.`)
} else {
  console.log('LIVE-4485 holds: the Member box is the loud block, and Join FREE and Join the Crew each open their form in place.')
}
