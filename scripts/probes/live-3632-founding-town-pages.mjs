// LIVE-3632: every founding-town card on /north-county-san-diego opens a page. A founding town with nothing listed
// renders (noindex, empty states) instead of 404ing; an unknown town still 404s.
import { readFileSync } from 'node:fs'
const s = readFileSync('app/discover/cities/[citySlug]/page.tsx', 'utf8')
const nc = readFileSync('components/frequency/site/pages/north-county/frequency-north-county.tsx', 'utf8')
const fails = []
if (!/href=\{`\/discover\/cities\/\$\{t\.slug\}`\}/.test(nc)) fails.push('north county cards no longer link /discover/cities/<slug> (re-check this probe)')
if (!/import \{ NORTH_COUNTY_TOWNS \} from '@\/lib\/marketing\/north-county'/.test(s)) fails.push('town page does not know the founding towns')
if (!/NORTH_COUNTY_TOWNS\.find\(/.test(s) || !/indexable: false \}/.test(s)) fails.push('a founding town with nothing listed still 404s')
if (!/if \(!founding\) return null/.test(s)) fails.push('unknown towns must still 404')
if (fails.length) { console.error('LIVE-3632 FAIL\n- ' + fails.join('\n- ')); process.exit(1) }
console.log('LIVE-3632 ok: founding-town pages never 404')
