// SCAN-1660: Season challenges show the live season (owner 2026-12-23 consistency walk).
// The Quest rolled to Season 2, but /crew/challenges still said "Season 1" and the season block read
// Season 1's challenge rows, counting earlier seasons' progress as done.
// Run: node scripts/probes/SCAN-1660.mjs
import fs from 'node:fs'

const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
const bad = []
const block = strip(fs.readFileSync('components/widgets/challenges/challenges-season.tsx', 'utf8'))
const page = strip(fs.readFileSync('app/(main)/crew/challenges/page.tsx', 'utf8'))
if (/const season = 1\b/.test(block)) bad.push('the season block still pins season = 1')
if (!/getCurrentSeason\(\)/.test(block)) bad.push('the season block does not read the live season')
if (/Season 1 progress/.test(block)) bad.push('the progress card still says "Season 1 progress"')
if (/\(progress \?\? \[\]\)\.filter\(\(p\) => p\.completed_at\)/.test(block)) bad.push('completed still counts progress rows from every season')
if (/Season 1/.test(page) || !/getCurrentSeason\(\)/.test(page)) bad.push('the page eyebrow still says Season 1')
if (bad.length) {
  console.error('SCAN-1660 FAIL\n - ' + bad.join('\n - '))
  process.exit(1)
}
console.log('SCAN-1660 OK: Season challenges read the live season')
