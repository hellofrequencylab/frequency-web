// SCAN-1611: an event's share card says the date AND the time (wall clock, read in UTC parts), and a series
// anchor names its NEXT date with how often it meets, not the first meeting months ago. Crawl of
// 2026-12-10: /events/tg-thrive-on-thursday-2026-10-15 shared "Thursday, October 15, 2026", no time.
import { readFileSync } from 'node:fs'
const route = readFileSync('app/(public)/events/[slug]/opengraph-image.tsx', 'utf8')
const card = readFileSync('lib/og/event-card.tsx', 'utf8')
const org = readFileSync('app/discover/events/organizer/[handle]/opengraph-image.tsx', 'utf8')
const bad = []
if (!/export function eventCardWhen/.test(card) || !/toLocaleTimeString\([^)]*timeZone: 'UTC'/.test(card)) bad.push('the event card prints no time, or reads the wall clock in the server zone')
if (!/isSeriesAnchor\(/.test(route) || !/loadSeriesDates\(/.test(route)) bad.push('a series anchor still shares its first stored date')
if (!/repeatChipLabel\(repeatFor\(ev\)/.test(route)) bad.push('a series card does not say how often it meets')
if (/weekday: 'long',\s*month: 'long'/.test(route)) bad.push('the date-only line is back')
if (!/ORGANIZER_ROW_CAP\}\+/.test(org)) bad.push('a host at the 100-row cap reads "100 upcoming events" exactly')
if (bad.length) { console.error('SCAN-1611: ' + bad.join('; ')); process.exit(1) }
console.log('SCAN-1611: event cards say the date and time, and a series names its next date')
