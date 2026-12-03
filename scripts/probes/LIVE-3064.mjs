// LIVE-3064 (2026-12-03: Rae Ann Wright scanned Daniel's tag, typed her name and email on /join, and never got further).
// The town step's "Turn on location" waits on the browser; a dismissed or ignored permission prompt never calls back,
// so the button spun "Finding you…" forever. Every location read now has a wall-clock deadline, and the join form
// says it plainly and offers typing a town or ZIP.
import { readFileSync } from 'node:fs'

const geo = readFileSync('lib/geo-browser.ts', 'utf8')
const join = readFileSync('components/frequency/site/pages/join/frequency-join.tsx', 'utf8')
const bad = []
if (!/setTimeout\(\(\) => done\(null\), deadlineMs\)/.test(geo)) bad.push('getBrowserPosition has no wall-clock deadline, so an unanswered prompt spins forever')
if (!/reversePlace\(pos\.lat, pos\.lng, ctrl\.signal\)/.test(join)) bad.push('the town lookup after location can hang with no timeout')
if (!/town or ZIP/.test(join)) bad.push('the join town step does not offer typing a town or ZIP')
if (bad.length) {
  console.error(`LIVE-3064 open:\n- ${bad.join('\n- ')}`)
  process.exit(1)
}
console.log('LIVE-3064 ok: the join town step can never spin forever; it falls back to typing a town or ZIP.')
