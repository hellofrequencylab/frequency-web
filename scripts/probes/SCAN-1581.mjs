#!/usr/bin/env node
// SCAN-1581 (owner 2026-12-09, "This isn't what we spoke of"): on /circles the Community shelf leads
// the page with a Start a Circle prompt that shows even when it is empty; House and local Spaces follow,
// and program rooms on hq (Business Hours, course cohorts) never reach any grid, Your Circles included.
import { readFileSync } from 'node:fs'

const r = (p) => readFileSync(p, 'utf8')
const bad = []
const body = r('components/frequency/members/circles/circles-body.tsx')
const at = (s) => body.indexOf(s)
const community = at('<Shelf id="community"')
for (const s of ['<Shelf id="near-you"', '<Shelf id="starters"', 'id="your-circles" aria-labelledby', '<Shelf id="frequency"', '<Shelf id="business"', '<FeaturedBusinessStrip spaces']) {
  if (at(s) < 0) bad.push(`missing ${s}`)
  else if (at(s) < community) bad.push(`${s} sits above Community Circles`)
}
if (!(at('<Shelf id="frequency"') < at('<Shelf id="business"'))) bad.push('local Spaces sit above House')
if (!body.includes('Anyone can start a Circle.')) bad.push('no always-on Start a Circle prompt')
const kind = r('lib/circles/kind.ts')
if (!/PROGRAM_ROOM_SPACE_SLUGS[^\n]*'hq'/.test(kind)) bad.push('hq is not a program room Space')
if (!/!isProgramRoom\(/.test(r('lib/circles/index-data.ts'))) bad.push('/circles does not drop program rooms')
if (bad.length) {
  console.error('SCAN-1581: ' + bad.join('; '))
  process.exit(1)
}
console.log('SCAN-1581: ok')
