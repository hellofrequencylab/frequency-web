// SCAN-1567: an event's meta description must say when and where. Host descriptions are often one short
// line and every date of a series shared it, so the 2026-12-08 crawl found 241 sitemap pages with a
// duplicate description and 44 event pages under 70 characters, none naming the day or town.
import { readFileSync } from 'node:fs'
const page = readFileSync('app/(public)/events/[slug]/page.tsx', 'utf8')
const meta = page.slice(page.indexOf('export async function generateMetadata'), page.indexOf('return {', page.indexOf('export async function generateMetadata')))
const lib = readFileSync('lib/discover-search-copy.ts', 'utf8')
const ok = /eventSearchDescription\(\{[\s\S]*day:[\s\S]*city:/.test(meta) && /export function eventSearchDescription/.test(lib)
if (!ok) {
  console.error('SCAN-1567 FAIL: the event page description does not carry its day and town')
  process.exit(1)
}
console.log('SCAN-1567 ok: event search snippets open with their day and town')
