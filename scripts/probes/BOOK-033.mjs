// BOOK-033: /walkthrough stays advertised at 15 minutes, with a small toggle for a 30 minute walkthrough and a
// 90 minute onboarding. Fails when the toggle is missing, when a length has no service of its own or no copy of
// its own, when old Book links to a longer length do not land on the page, or when a longer length loses the
// walkthrough's follow-on rules (confirm at booking, Deal, follow-ups).
import { readFileSync } from 'node:fs'
const read = (p) => readFileSync(p, 'utf8')
const bad = []
const call = read('lib/events/creator-call.ts')
const body = read('components/frequency/site/pages/funnel/frequency-walkthrough.tsx')
const page = read('app/walkthrough/page.tsx')
const book = read('app/(main)/spaces/[slug]/(profile)/book/page.tsx')
const booking = read('lib/spaces/booking.ts')
const deal = read('lib/crm/creator-deal.ts')
const follow = read('lib/crm/walkthrough-followups.ts')
for (const label of ['15 Minute Overview', '30 Minute Walkthrough', '90 Minute Onboarding']) {
  if (!call.includes(`label: '${label}'`)) bad.push(`no "${label}" option`)
}
if (!/minutes: 15,\s*serviceId: CREATOR_CALL_SERVICE_ID/.test(call)) bad.push('15 minutes is not the advertised default')
if ((call.match(/title: 'Book a \d+\u2011minute/g) ?? []).length !== 3) bad.push('each length does not have its own heading')
if (!/className="fwk-len"/.test(body) || !/aria-current=\{o\.minutes === option\.minutes/.test(body)) bad.push('no length toggle on the page')
if (!/\{option\.title\}/.test(body) || !/\{option\.lede\}/.test(body) || !/option\.cover\.map/.test(body)) bad.push('the copy does not change per length')
if (!/only=\{\{ serviceId: longer \}\}/.test(body)) bad.push('a longer length does not book its own service')
if (!/walkthroughOption\(query\.length\)/.test(page)) bad.push('the page does not read ?length=')
if (!/walkthroughOptionForService\(serviceId\)/.test(book)) bad.push('Book links to a longer length do not open /walkthrough')
if (!/walkthroughServiceId\(serviceTypeId\) === CREATOR_CALL_SERVICE_ID/.test(booking)) bad.push('a longer length waits on the email click')
if (!/walkthroughServiceId\(input\.serviceTypeId\)/.test(deal)) bad.push('a longer length opens no Deal')
if (!/walkthroughServiceId\(input\.serviceTypeId\) !== CREATOR_CALL_SERVICE_ID/.test(follow)) bad.push('a longer length gets no follow-ups')
if (bad.length) {
  console.error('BOOK-033: ' + bad.join(' | '))
  process.exit(1)
}
console.log('BOOK-033 ok: /walkthrough is 15 minutes by default with a 30 and 90 minute toggle, each with its own copy and service')
