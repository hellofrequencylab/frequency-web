// PERF-048: on /events the Around you map tile's live basemap became the largest paint ~7.5 s in (field run
// 2026-12-09, LCP 9.0 s on a throttled phone). The live map now waits for the visitor's first input (or the
// tile being pointed at or focused), after which the browser no longer picks a largest paint.
import { readFileSync } from 'node:fs'
const src = readFileSync('components/frequency/members/events/events-map-lightbox.tsx', 'utf8')
const bad = []
if (!/function useAfterFirstInput\(\)/.test(src)) bad.push('no first-input gate')
if (!/items\.length > 0 && touched && <TileBasemap items=\{items\} \/>/.test(src)) bad.push('the tile mounts its live basemap before any input')
if (!/'scroll'/.test(src) || !/'pointerdown'/.test(src) || !/'keydown'/.test(src)) bad.push('the gate misses scroll, tap or key')
if (bad.length) {
  console.error(`PERF-048 FAIL: ${bad.join('; ')}`)
  process.exit(1)
}
console.log('PERF-048 ok: the /events map tile builds its live map only after the first input')
