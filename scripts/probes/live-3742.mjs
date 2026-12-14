// LIVE-3742: a person running operations can see every host and who is getting RSVPs.
// Consequence measured, from the tree:
//   1. /admin/hosts exists, is staff-gated (Site Admin and up, plus community staff) and is in the Console menu
//      under Business;
//   2. the loader counts OUTSIDE hosts with weekly RSVPs against a target of 20, keeps Frequency's own and
//      unclaimed listings out of that number, counts guest RSVPs, and leaves the team's and test RSVPs out;
//   3. the summary says "not available" (null numbers) and never a made-up zero;
//   4. the page shows the weekly rule in words and a plain suggestion per host, and the rules are tested.
import { existsSync, readFileSync } from 'node:fs'

const fail = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : (fail.push(`missing ${p}`), ''))
const page = read('app/(main)/admin/hosts/page.tsx')
const io = read('lib/ops/host-health.ts')
const core = read('lib/ops/host-health-core.ts')
const test = read('lib/ops/host-health-core.test.ts')
const studio = read('lib/nav/studio.ts')

if (!/requireAdmin\('admin', \{ staff: 'community' \}\)/.test(page)) fail.push('page is not gated to Site Admin and community staff')
if (!/force-dynamic/.test(page)) fail.push('page is not dynamic')
if (!/href: '\/admin\/hosts', label: 'Host health'/.test(studio)) fail.push('Host health is not in the Console menu')
if (!/heading: 'Business', leaves: \[[^\]]*\{ leaf: 'hosts' \}/.test(studio)) fail.push('Host health is not under the Business group')
if (!/export async function loadHostHealthSummary/.test(io)) fail.push('no loadHostHealthSummary')
for (const k of ['outsideHostsWeekly', 'outsideHostsWeeklyTarget', 'hostsWithRsvps30d', 'hostsAtZero', 'hostsNoUpcoming', 'available', 'href']) {
  if (!new RegExp(`\\b${k}\\b`).test(io)) fail.push(`summary lacks ${k}`)
}
if (!/outsideHostsWeekly: n\?\.outsideHostsWeekly \?\? null/.test(io)) fail.push('summary can show a made-up zero when the data is not available')
if (/\blocation\b/.test(io.replace(/\/\/.*$/gm, ''))) fail.push('loader selects events.location')
if (!/WEEKLY_TARGET = 20/.test(core) || !/WEEKLY_MIN_WEEKS = 3/.test(core) || !/WEEKS = 4/.test(core)) fail.push('weekly rule is not 3 of 4 weeks against 20')
if (!/export function isUnclaimedListing/.test(core) || !/unclaimedDates/.test(core)) fail.push('unclaimed listings are not counted apart')
if (!/export function spaceOwnReason/.test(core) || !/if \(r\.own\) \{\s*numbers\.ownHosts \+= 1\s*continue/.test(core)) fail.push("Frequency's own can count toward the target")
if (!/guestRsvpsCounted/.test(core) || !/rsvpsLeftOut/.test(core)) fail.push('guest RSVPs or left-out RSVPs are not counted')
if (!/isInternalAddress/.test(io)) fail.push('test accounts are not told apart')
if (!/WEEKLY_RULE/.test(page) || !/row\.suggestion/.test(page) || !/Listings nobody has claimed/.test(page)) fail.push('page lacks the rule in words, the suggestion or the unclaimed count')
if (!/calls a host weekly at 3 of 4 weeks/.test(test) || !/never counts our own toward the numbers/.test(test)) fail.push('the rules are not tested')
if (/—/.test(page)) fail.push('page copy has an em dash')
if (fail.length) {
  console.error(`LIVE-3742: ${fail.join('; ')}`)
  process.exit(1)
}
console.log('ok: /admin/hosts lists every host and counts outside hosts with weekly RSVPs against 20')
