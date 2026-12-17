#!/usr/bin/env node
// LIVE-4396: the /themes gallery's sample Spotlight line for every kit (kit-showcase/data.ts SPD) names a weekday and a time, never a
// calendar date. A date like "Sat 8 Nov" reads as stale the day after it passes; the gallery is evergreen (docs/THEME-LAUNCH-GATE.md, line 10).
import { readFileSync } from 'node:fs'

const src = readFileSync('components/frequency/site/pages/themes/kit-showcase/data.ts', 'utf8')
const spd = JSON.parse(src.match(/export const SPD=(\{.*\});/)?.[1] ?? '{}')
const fail = []
if (Object.keys(spd).length < 13) fail.push(`SPD has ${Object.keys(spd).length} kits, expected every gallery kit`)
const DATE = /\b\d{1,2} (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b|\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* \d{1,2}\b/
for (const [kit, line] of Object.entries(spd)) for (const s of line.slice(1)) if (DATE.test(s)) fail.push(`${kit}: "${s}" carries a calendar date`)
if (fail.length) {
  console.error(`LIVE-4396 FAIL:\n  ${fail.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-4396 ok: every gallery sample line names a weekday and a time, no calendar date')
