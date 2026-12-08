// SCAN-1561: an ARCHIVED, LISTED Circle of a real Space (The Group's sub-Circles, archived by the realign and
// never written to retired_space_circles) must 308 to its Space's profile, not 404; a signed-out member
// Circle link must resolve the same forward instead of dropping the visitor on the home page; and the event
// scrape guard must give link previews and Google's ad and general fetchers the crawler window.
import { readFileSync } from 'node:fs'

const fail = (m) => { console.error(`SCAN-1561 FAIL: ${m}`); process.exit(1) }
const read = (f) => readFileSync(f, 'utf8')
const retired = read('lib/circles/retired-space-circle.ts')
if (!/\.eq\('status', 'archived'\)/.test(retired) || !/\.eq\('unlisted', false\)/.test(retired)) {
  fail('retiredSpaceCircleHome does not fall back to archived listed Circles')
}
if (!/archivedListedCircleSpace\(slugOrId\)/.test(retired)) fail('the archived-Circle read is not wired into retiredSpaceCircleHome')
const layout = read('app/(main)/layout.tsx')
const circleBranch = layout.slice(layout.indexOf("match.lookup === 'circle'"), layout.indexOf("match.lookup === 'journey'"))
if (!/retiredSpaceCircleHome\(match\.segment\)/.test(circleBranch)) fail('a signed-out /circles/<slug> link to a retired Circle still goes home')
const guard = read('lib/security/event-scrape-guard.ts')
const known = guard.slice(guard.indexOf('export const KNOWN_CRAWLERS'), guard.indexOf('] as const', guard.indexOf('export const KNOWN_CRAWLERS')))
for (const ua of ['AdsBot-Google', 'GoogleOther', 'facebookexternalhit', 'Twitterbot', 'LinkedInBot', 'Slackbot']) {
  if (!known.includes(`'${ua}'`)) fail(`${ua} is not a known crawler, so it shares the 150 an hour signed-out window`)
}
console.log('SCAN-1561 ok: archived listed Circles forward to their Space on both routes; previews and Google fetchers get the crawler window')
