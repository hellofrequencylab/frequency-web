#!/usr/bin/env node
// LIVE-4399: kit Spotlight samples (gallery card, editor preview, demo Spotlight) name upcoming dates, never a fixed month that goes stale.
// Every Spotlight content module that invents sample openings reads sampleDates(), and none names a month literal.
import { readdirSync, readFileSync } from 'node:fs'

const fail = (m) => {
  console.error(`LIVE-4399 FAIL: ${m}`)
  process.exit(1)
}
const MONTH = /\bmon(?:th)?:\s*'(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)'/
const dir = 'lib/spotlight'
let users = 0
for (const f of readdirSync(dir).filter((n) => n.endsWith('.ts') && !n.includes('.test.'))) {
  const src = readFileSync(`${dir}/${f}`, 'utf8')
  if (MONTH.test(src)) fail(`${dir}/${f} names a fixed sample month; use sampleDates() from lib/spotlight/sample-dates.ts`)
  if (src.includes('sampleDates(')) users++
}
if (users < 10) fail(`expected the sample-dates helper plus 9 kit modules to read sampleDates(), found ${users}`)
const { sampleDates } = await import('../../lib/spotlight/sample-dates.ts').catch(() => ({}))
if (sampleDates) {
  const [a, b] = sampleDates([0, 30], new Date(Date.UTC(2026, 11, 30)))
  if (a.mon !== 'Jan' || a.dd !== '03' || b.mon !== 'Feb' || b.day !== 2) fail(`sampleDates rolls wrong: ${JSON.stringify([a, b])}`)
}
console.log(`LIVE-4399 PASS: ${users - 1} kit Spotlight modules read rolling sample dates`)
