#!/usr/bin/env node
// LIVE-1082: the Feed post stream is grouped into meaningful shelves, not one flat interleave.
import { readFileSync } from 'node:fs'

const body = readFileSync('components/frequency/members/feed/posts.tsx', 'utf8')
const bad = []
for (const t of ['From your Circles', 'From your people', 'Worth a look', 'Around the community']) {
  if (!body.includes(t)) bad.push(`no "${t}" shelf`)
}
// Repinned 2026-12-09 (LIVE-3280, owner ruling "This week's plan"): the stream is finite, the last 30 days with
// no Show more, so the Feed ends at the caught-up card.
if (/<details/.test(body) || !/const FRESH_DAYS = 30/.test(body)) bad.push('the stream is not the finite last 30 days')
if (!/StreamShelf/.test(body)) bad.push('no StreamShelf')
if (bad.length) {
  console.error(bad.join('\n'))
  process.exit(1)
}
console.log('feed stream groups ok')
