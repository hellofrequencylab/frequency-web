// SCAN-1562: a repeating event must keep about two months of upcoming dates indexable. With 2, Google crawled
// later dates while they said noindex and dropped them (Search Console 2026-12-08: 45 event dates excluded).
import { readFileSync } from 'node:fs'
const src = readFileSync('lib/events/series.ts', 'utf8')
const m = /export const DEFAULT_INDEXED_OCCURRENCES = (\d+)/.exec(src)
if (!m || Number(m[1]) < 8) {
  console.error(`SCAN-1562 FAIL: DEFAULT_INDEXED_OCCURRENCES is ${m?.[1]}, under 8`)
  process.exit(1)
}
console.log(`SCAN-1562 ok: ${m[1]} upcoming dates per series stay indexable`)
