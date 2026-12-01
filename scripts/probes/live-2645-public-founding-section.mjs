// LIVE-2645 (owner 2026-12-01, beta launch audit card "Public Founding section on /pricing"): the Founding
// Year is sold in public. /pricing shows a Founding section (Business and Collective, read from FOUNDING_YEAR,
// with the seats left), its buttons go through /pricing/founding/<plan>, and that route never needs a session
// first and never starts the 72-hour clock. Each check reads code with comments stripped.
import { readFileSync } from 'node:fs'

const bad = []
const read = (f) => {
  try {
    return readFileSync(f, 'utf8')
  } catch {
    bad.push(`cannot read ${f}`)
    return ''
  }
}
const code = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

const page = code(read('app/(marketing)/pricing/page.tsx'))
if (!/founderSeatsTaken\(\)/.test(page) || !/founding=\{founding\}/.test(page)) bad.push('/pricing does not pass the Founding offer and seat count to the page body')
if (!/foundingYearOpen\(\)/.test(page)) bad.push('/pricing shows the Founding section whether or not it still sells')
const body = code(read('components/frequency/site/pages/pricing/frequency-pricing.tsx'))
if (!/id="founding"/.test(body)) bad.push('no #founding section for the emails to land on')
if (!/FOUNDING_YEAR\.priceCents\.business/.test(body) || !/FOUNDING_YEAR\.priceCents\.collective/.test(body)) bad.push('the Founding section does not read both prices from FOUNDING_YEAR')
if (/\$4\d\d|\$99\d/.test(body)) bad.push('a Founding price is typed into the page body')
if (!/foundingStartHref\('business'\)/.test(body) || !/foundingStartHref\('collective'\)/.test(body)) bad.push('the Founding buttons do not go through /pricing/founding/<plan>')
const links = code(read('lib/pricing/founding-links.ts'))
if (!/\/spaces\/new\?plan=\$\{plan\}/.test(links)) bad.push('a visitor with no Space is not sent to start one with the plan named')
if (!/settings\/billing/.test(links)) bad.push('an owner is not sent to their plan page')
const route = code(read('app/(marketing)/pricing/founding/[plan]/route.ts'))
if (!/resolveFoundingStart\(/.test(route)) bad.push('the Founding route does not resolve through founding-links')
if (/startOperatorOffer|sign-in/.test(route + links)) bad.push('the Founding path starts the 72-hour clock or puts a sign-in wall first')
const faq = code(read('app/(marketing)/pricing/pricing-faq.ts'))
if (/Check \/pricing for current availability/.test(faq)) bad.push('the pricing FAQ still points /pricing at itself for the Founding Year')

if (bad.length) {
  console.error(`LIVE-2645 open:\n - ${bad.join('\n - ')}`)
  process.exit(1)
}
console.log('LIVE-2645 holds: /pricing sells the Founding Year in public, with live seats, through a session-free route.')
