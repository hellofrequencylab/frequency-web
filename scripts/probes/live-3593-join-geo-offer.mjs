// LIVE-3593: the /join beta offer speaks to where the visitor is (owner 2026-12-11: "make sure it's geolocated for
// people who are not in North County"). North County keeps "Find your people in North County"; other cities get
// their own name and an honest "started in North County" line; no location gets a plain version. Production
// never takes the ?geo= preview override.
import { readFileSync } from 'node:fs'

const page = readFileSync('app/join/(induction)/page.tsx', 'utf8')
const join = readFileSync('components/frequency/site/pages/join/frequency-join.tsx', 'utf8')
const area = readFileSync('components/frequency/site/pages/join/join-area.ts', 'utf8')
const fails = []

if (!/x-vercel-ip-city/.test(area) || !/decodeURIComponent/.test(area)) fails.push('area: does not read the encoded city header')
if (!/FOUNDING_CITIES/.test(area)) fails.push('area: North County is not the founding cities list')
if (!/joinAreaFrom\(/.test(page) || !/area=\{area\}/.test(page)) fails.push('page: area not read or not passed')
if (!/process\.env\.VERCEL_ENV !== 'production' && geoParam/.test(page)) fails.push('page: ?geo= override is not preview-only')
if (!/'Find your people in North County'/.test(join)) fails.push('join: North County headline gone')
if (!/`Find your people in \$\{town\}`/.test(join)) fails.push('join: other cities are not named')
if (!/'Find your people near you'/.test(join)) fails.push('join: no plain version without a location')
if (!/Frequency started in \{FOUNDING_PLACE\}/.test(join)) fails.push('join: away copy claims local events')
if (!/gatherings this week in North County/.test(join)) fails.push('join: away proof does not say where the counts are')

if (fails.length) {
  console.error('LIVE-3593 FAIL\n- ' + fails.join('\n- '))
  process.exit(1)
}
console.log('LIVE-3593 ok: /join names North County, another city, or nobody, and keeps the proof honest')
