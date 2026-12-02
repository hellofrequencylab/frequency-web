#!/usr/bin/env node
// PERF-043: the /events list's first row photo is the page's largest paint, so it must not be lazy.
// The rest of the list stays lazy (PERF-014: sixty eager banners was 3.75 MB before scrolling).
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const card = read('components/frequency/members/events/event-card.tsx')
const body = read('components/frequency/members/events/events-body.tsx')
const bad = []
if (!/loading="lazy"\s*\{\.\.\.\(first \? \{ loading: 'eager' as const, fetchPriority: 'high' as const \} : \{\}\)\}/.test(card)) bad.push('the first row photo is lazy like the rest (no eager, high-priority override)')
const m = body.match(/shown\.map\(\(e, i\) => <FqEventCard [^>]*first=\{i < (\d+)\}/)
if (!m) bad.push('the list does not mark its first row')
else if (Number(m[1]) > 3) bad.push(`first=${m[1]} rows load eagerly; keep it to one row (PERF-014)`)
if (/_next\/image/.test(card)) bad.push('the card uses the paid optimizer')
if (bad.length) {
  console.error(`PERF-043 FAIL: ${bad.join('; ')}`)
  process.exit(1)
}
console.log('PERF-043 ok: the first /events row photo loads at once, high priority; the rest stay lazy')
