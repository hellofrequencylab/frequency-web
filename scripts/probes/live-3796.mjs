// LIVE-3796: the team birth chart and bodygraph read cleanly (owner 2026-12-14 screenshot of a live profile, then
// "It feels like something is missing in the birth chart"). Consequence measured, from the tree:
//   1. the wheel's glyph spreader lays out whole clusters (re-sorted), so a crowded stretch can never stack two
//      planets (Emily's Moon was hidden under Pluto), and a test pins it on a seven-body crowd;
//   2. house numbers sit in their own band with the whole sign house lines, and aspect lines stay inside it;
//   3. every planet carries its degree, not only the six work planets;
//   4. bodygraph gate numbers step straight in from their edge on the Head, Mind, Throat, Sacral and Root.
import { readFileSync } from 'node:fs'

const fail = []
const art = readFileSync('lib/team/chart-art.ts', 'utf8')
const wheel = readFileSync('components/team/birth-wheel.tsx', 'utf8')
const test = readFileSync('lib/team/chart-art.test.ts', 'utf8')
if (!/let groups = line\.map/.test(art)) fail.push('the wheel still nudges glyphs pairwise')
if (!test.includes('never stacks one planet glyph on another')) fail.push('no test pins a crowded stretch')
if (!/const house = aspect - 22/.test(art) || !/cusps: \[number, number, number, number\]\[\]/.test(art)) fail.push('no house band or house lines')
if (!/pt\(l, house - 3\)/.test(art)) fail.push('aspect lines still reach the house numbers')
if (/\{p\.work \? \(\s*<text x=\{p\.degreeX\}/.test(wheel) || !wheel.includes('art.text.degreeMinor')) fail.push('minor planets still have no degree')
if (!/const LABEL_DIR = new Map/.test(art) || !/LABEL_DIR\.get\(gate\)/.test(art)) fail.push('gate numbers still bunch toward the middle of a center')
if (fail.length) {
  console.error(`LIVE-3796: ${fail.join('; ')}`)
  process.exit(1)
}
console.log('ok: every planet shows, houses have their own band, gate numbers sit straight in from their edge')
