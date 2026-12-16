#!/usr/bin/env node
// LIVE-4210 (owner card 2026-12-16, buy path audit: "Pay first, hide the free card"): a Founding Year is paid BEFORE
// any setup. Every Founding Year button (through /pricing/founding/<plan>) sends someone with no Space to the public
// /founding/<plan> page: an email (and the code it sends) for a visitor, then the card form on the page. After paying,
// /spaces/<slug>/welcome leads with booking the 15-minute setup call; the name, the offer and the look are optional,
// with the look as the default plus three suggestions and an empty slot for the one-button theme upsell.
//
// Two ways to run it, the same shape as scripts/probes/live-3812-spaces-stay-free.mjs:
//   node scripts/probes/live-4210-pay-first-founder.mjs
//       checks the new truth from source.
//   node scripts/probes/live-4210-pay-first-founder.mjs scripts/probes/<older-probe>.mjs
//       for a row this ruling supersedes: checks the new truth, then runs the older probe and passes only if it
//       passes or every line it fails on is one this ruling retired (SUPERSEDED below).
import { existsSync, readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const code = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
const bad = []

// 1. No Space yet: every Founding Year button lands on the pay-first page, period kept.
const links = code(read('lib/pricing/founding-links.ts'))
if (!/if \(slugs\.length === 0\) return founderPayFirstHref\(plan, period\)/.test(links)) bad.push('a person with no Space is not sent to the pay-first page')
if (!/`\/founding\/\$\{plan\}\?period=month`/.test(links)) bad.push('the pay-first link drops the monthly period')
if (/\/spaces\/new\?plan=/.test(links)) bad.push('a Founding Year button still opens the Space builder before payment')

// 2. The pay-first page is public: a visitor is never bounced to sign in first.
const pagePath = 'app/(public)/founding/[plan]/page.tsx'
const page = code(read(pagePath))
if (!page) bad.push(`${pagePath} is missing`)
if (existsSync('app/(main)/founding/[plan]/page.tsx')) bad.push('the pay-first page still sits in the member group, which sends visitors to sign in')
if (/sign-in/.test(page)) bad.push('the pay-first page puts a sign-in wall before the card')
if (!/signedIn=\{Boolean\(profileId\)\}/.test(page) || !/FOUNDING_YEAR\.priceCents\[plan\]/.test(page)) bad.push('the pay-first page does not price the plan named or know a visitor from a member')

// 3. Email, then card: the visitor's step is the /join send and code, and the card form is the on-page checkout.
const card = code(read('components/founder/founder-pay-first.tsx'))
for (const [re, msg] of [
  [/sendSignupLink\(fd\)/, 'the email step does not send the sign-in code'],
  [/<EmailCodeForm email=\{sentTo\} \/>/, 'the email step does not take the code on the page'],
  [/startFounderCheckout\(\{ plan, period \}\)/, 'the button does not start the Founding Year checkout'],
  [/r\.data\.clientSecret/, 'the on-page card form is not offered'],
  [/forceHosted: true/, 'a failed card form has no hosted fallback'],
  [/\/spaces\/\$\{session\.slug\}\/welcome/, 'paying does not lead on to the welcome step'],
]) if (!re.test(card)) bad.push(msg)

// 4. After paying: the setup call first, then optional name, offer and look, with the upsell slot.
const welcome = code(read('app/(main)/spaces/[slug]/welcome/page.tsx'))
const callAt = welcome.indexOf('<WalkthroughBooking')
const formAt = welcome.indexOf('<FounderSetupForm')
if (callAt < 0 || formAt < 0 || callAt > formAt) bad.push('the welcome step does not lead with booking the setup call')
if (!/founderThemeSuggestions\(/.test(welcome)) bad.push('the welcome step does not suggest looks for their kind of work')
const form = code(read('components/founder/founder-setup-form.tsx'))
if (!/<ThemeUpsellSlot spaceId=\{spaceId\} themeId=\{theme\} \/>/.test(form)) bad.push('the look step has no theme upsell slot')
if (!/Skip for now/.test(form)) bad.push('the optional fields cannot be skipped')
if (!/export function ThemeUpsellSlot/.test(read('components/founder/theme-upsell-slot.tsx'))) bad.push('components/founder/theme-upsell-slot.tsx is missing')
const pure = code(read('lib/founder/pay-first.ts'))
if (!/export function founderThemeSuggestions/.test(pure) || !/FOUNDER_DEFAULT_THEME = 'new-world'/.test(pure)) bad.push('New World is not the default with three suggestions beside it')

if (bad.length) {
  console.error('LIVE-4210 open:\n - ' + bad.join('\n - '))
  process.exit(1)
}

// 5. A superseded row: run its probe and allow only the lines this ruling retired.
const SUPERSEDED = [
  /a visitor with no Space is not sent to start one with the plan named/, // LIVE-2645
  /a visitor with no Space loses the period/, // LIVE-3047
]
const FRAME = /^(\s*$|\s*at |node:|.*fails on lines this ruling did not retire:\s*$|[A-Z]+-\d+[^:]*(FAIL|failed|open|FAILED)\b.*:?\s*$)/
const older = process.argv[2]
if (older) {
  if (!/^scripts\/probes\/[\w.-]+\.mjs$/.test(older) || !existsSync(older)) {
    console.error(`LIVE-4210: no such probe ${older}`)
    process.exit(1)
  }
  const run = spawnSync(process.execPath, [older], { encoding: 'utf8' })
  if (run.status !== 0) {
    const findings = `${run.stdout}\n${run.stderr}`
      .split('\n')
      .map((l) => l.replace(/^\s*[-✗•]\s*/, '').trim())
      .filter((l) => l && !FRAME.test(l))
    const real = findings.filter((l) => !SUPERSEDED.some((re) => re.test(l)))
    if (real.length || !findings.length) {
      console.error(`LIVE-4210: ${older} fails on lines this ruling did not retire:\n - ${(real.length ? real : findings).join('\n - ')}`)
      process.exit(1)
    }
  }
  console.log(run.status === 0 ? `LIVE-4210 holds, and ${older} passes.` : `LIVE-4210 holds, and ${older} fails only on lines the 2026-12-16 ruling retired.`)
} else {
  console.log('LIVE-4210 holds: a Founding Year is paid first (email, then card), and the setup call, name and look come after.')
}
