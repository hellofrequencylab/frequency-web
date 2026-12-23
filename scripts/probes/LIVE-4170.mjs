// LIVE-4170 probe: every seat has a ticket pass the host can scan at the door. The pass is an HMAC over one
// seat (a forged one reads as not a ticket), the scanner page gets the camera, Manage, the event page and a
// guest's spot page all lead to it, and the door's only write is the host's attendance mark.
import { readFileSync, existsSync } from 'node:fs'

const fail = (m) => { console.error(`LIVE-4170: ${m}`); process.exit(1) }
const read = (f) => { if (!existsSync(f)) fail(`${f} is missing`); return readFileSync(f, 'utf8') }

const pass = read('lib/events/ticket-pass.ts')
if (!/timingSafeEqual\(want, got\)/.test(pass)) fail('the pass token is not checked against its HMAC')
for (const k of ['not_valid', 'pending', 'waitlist', 'already_in', 'owes', 'admit']) {
  if (!new RegExp(`kind: '${k}'`).test(pass)) fail(`the door rule never says ${k}`)
}
const rule = pass.slice(pass.indexOf('export function doorVerdict('))
const order = ["{ kind: 'not_valid' }", "{ kind: 'already_in'", "{ kind: 'owes'", "return { kind: 'admit' }"].map((s) => rule.indexOf(s))
if (order.some((i) => i < 0) || order.some((i, n) => n > 0 && i < order[n - 1])) fail('the door rule is out of order (refuse, already in, owes, admit)')

const store = read('lib/events/ticket-pass-store.ts')
if (!/verifyTicketPass\(token\)/.test(store)) fail('the ticket page reads a seat without verifying its token')
if (!/setSeatAttended\(/.test(store) || /engagement_events|awardZaps|zaps/i.test(store)) fail('the door write is not just the host attendance mark')

const actions = read('app/(main)/scan/door/[slug]/actions.ts')
if (!/return \(await doorAccess\(eventId, profileId\)\) \? profileId : null/.test(actions) || (actions.match(/await authorize\(eventId\)/g) ?? []).length < 2) fail('a door action runs without the manager gate')
const gate = read('lib/events/door-access.ts')
if (!/ev\.host_id === profileId\) return 'host'/.test(gate) || !/isEventCohost\(eventId, profileId\)/.test(gate) || !/holdsEventsOnSpace\(spaceId, profileId\)/.test(gate)) fail('the door gate no longer asks for the host, a cohost or Events staff')
read('app/(main)/scan/door/[slug]/page.tsx')
read('app/(main)/events/[slug]/ticket/[token]/page.tsx')
read('app/(main)/events/[slug]/ticket/page.tsx')

const cfg = read('next.config.ts')
if (!/CAMERA_ROUTES = \[[^\]]*'\/scan\/door\/:slug'/.test(cfg) || !/CAMERA_ROUTE_PATTERNS = \[[^\]]*'scan\/door\/\[\^\/\]\+'/.test(cfg)) fail('the door scanner route does not get camera=(self)')

if (!/href=\{`\/scan\/door\/\$\{event\.slug\}`\}/.test(read('app/(main)/events/[slug]/manage/page.tsx'))) fail('Manage does not link to Scan tickets')
if (!/\/events\/\$\{event\.slug\}\/ticket`/.test(read('app/(main)/events/[slug]/event-member-page.tsx'))) fail('the event page has no Show my ticket link')
if (!/signTicketPass\('rsvp', seat\.rsvpId\)/.test(read('app/(main)/events/[slug]/seat/[token]/page.tsx'))) fail("a guest's spot page has no Show my ticket link")
if (!existsSync('content/help/leading/tickets-and-door-check-in.md')) fail('no help article for hosts')
console.log('LIVE-4170: every seat has a signed ticket QR, and hosts scan it at the door to check people in')
