// LIVE-4250 (owner 2026-12-16, "This layout and pricing is weird"): the /founding/<plan> pay page is laid out for the
// public site (its own padded section, two columns: what you get beside the card), not a member-shell Focus page whose
// kicker sat under the public header. The price reads against an honest anchor: while a Founding Year includes the
// course, a year of the plan at its regular yearly price PLUS the course, never a bare "$490 a year" strike.
import { readFileSync } from 'node:fs'

const page = readFileSync('app/(public)/founding/[plan]/page.tsx', 'utf8')
const card = readFileSync('components/founder/founder-pay-first.tsx', 'utf8')
const fails = []
if (/FocusTemplate/.test(page)) fails.push('page still renders through FocusTemplate (member-shell padding under the public header)')
if (!/md:grid-cols-\[/.test(page)) fails.push('page has no two-column layout beside the card')
if (!/What you get/.test(page)) fails.push('page does not list what the Founding Year includes')
if (!/BOC_CREDIT_CENTS/.test(page) || !/bocBonusStage/.test(page)) fails.push('price anchor does not count the included course')
if (/<s className/.test(card)) fails.push('card still strikes the regular yearly price')
if (fails.length) {
  console.error('LIVE-4250 FAIL\n- ' + fails.join('\n- '))
  process.exit(1)
}
console.log('LIVE-4250 ok: public layout, what-you-get list, course-inclusive anchor')
