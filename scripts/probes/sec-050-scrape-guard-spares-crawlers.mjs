// SEC-050: the event scrape guard never traps or squeezes a search or AI crawler, and calendar apps polling a
// subscribed feed get the roomy feed window (review of 2026-12-01, follows SEC-049).
import { readFileSync } from 'node:fs'

const bad = []
const guard = readFileSync('lib/security/event-scrape-guard.ts', 'utf8')
const robots = readFileSync('app/robots.ts', 'utf8')
const crawlers = guard.match(/export const KNOWN_CRAWLERS = \[([\s\S]*?)\]/)?.[1]?.toLowerCase() ?? ''
const aiBots = [...(robots.match(/const AI_BOTS = \[([\s\S]*?)\]/)?.[1] ?? '').matchAll(/"([^"]+)"/g)].map((m) => m[1])
for (const bot of aiBots) {
  if (bot === 'Google-Extended') continue // a robots.txt token only; Google crawls as Googlebot
  if (!crawlers.split(/['\s,]+/).some((t) => t && bot.toLowerCase().includes(t))) bad.push(`robots.txt welcomes ${bot} but the guard does not know it, so it gets the signed-out window`)
}
if (!/if \(!signedIn && !crawler\) await markFor\(`event-trap:/.test(guard)) bad.push('the trap still marks a known crawler address, so a Googlebot with an old robots.txt could be refused for a day')
if (!/signedIn \|\| who === 'crawler' \? Promise\.resolve\(false\)/.test(guard)) bad.push('a marked address still refuses known crawlers')
if (!/CALENDAR_CLIENTS = \[[\s\S]*?'Google-Calendar-Importer'/.test(guard) || !/surface === 'feed' && isCalendarClient\(ua\)/.test(guard)) bad.push('calendar apps polling a feed from a shared address still get the 40 per hour window')
if (bad.length) {
  console.error('SEC-050: ' + bad.join('; '))
  process.exit(1)
}
console.log('SEC-050: crawlers are never trapped, every robots.txt AI bot is known, calendar apps get the feed window')
