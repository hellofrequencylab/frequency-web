// SCAN-1565: the llms.txt "This week" list must name the day the host typed. starts_at is the wall clock
// stored as UTC parts, so the day label has to go through eventInstant; formatting the raw value in Pacific
// printed a midnight Dec 8 start as "Monday, December 7" on production 2026-12-08.
import { readFileSync } from 'node:fs'
const src = readFileSync('lib/seo/llms-local.ts', 'utf8')
const fn = /export function eventDayLabel[\s\S]*?\n}\n/.exec(src)?.[0] ?? ''
if (!/eventInstant\(/.test(fn)) {
  console.error('SCAN-1565 FAIL: eventDayLabel formats starts_at without eventInstant, so an early-morning start prints the day before')
  process.exit(1)
}
console.log('SCAN-1565 ok: eventDayLabel reads starts_at as the wall clock via eventInstant')
