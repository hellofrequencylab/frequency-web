// LIVE-4078 probe: on a month row with project bars, each day names its grid column. The strip of bars fills
// the row's one grid line, so a day left to auto-placement was pushed into seven new columns past the strip:
// the bars drew zero wide in the Sunday cell and the week grew to fourteen columns (seen live 2026-12-16).
import { readFileSync } from 'node:fs'

const fail = (m) => { console.error(`LIVE-4078: ${m}`); process.exit(1) }
const month = readFileSync('components/calendar-suite/suite-month.tsx', 'utf8')
if (!/const place = rows \? \{ gridColumn: col \+ 1 \} : undefined/.test(month)) fail('days under a strip of project bars do not name their column')
const uses = month.match(/style=\{place\}/g)?.length ?? 0
if (uses < 2) fail('both in-month and out-of-month days must name their column')
console.log('LIVE-4078: month days under project bars keep their own columns')
