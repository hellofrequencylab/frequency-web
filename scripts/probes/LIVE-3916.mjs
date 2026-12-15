// LIVE-3916 probe: the plain Projects view is the team's own work; deals show under Deals alone.
import { readFileSync } from 'node:fs'

const fail = (m) => { console.error(`LIVE-3916: ${m}`); process.exit(1) }
const lib = readFileSync('lib/calendar/plans-place.ts', 'utf8')
if (!/if \(!def \|\| def\.targets === null\) return targetKind !== 'client'/.test(lib)) fail('the plain Projects view still keeps deals')
if (!/\{ key: 'all', label: 'Projects', targets: null \}/.test(lib)) fail('the first chip still reads All while it hides deals')
const place = readFileSync('app/(main)/spaces/[slug]/settings/plans/plans-place.tsx', 'utf8')
if (!/const showLoose = looseDeals\.length > 0 && kind === 'clients' && !narrowed/.test(place)) fail('deals not started still lead the plain view')
if (!/No projects besides your deals/.test(place) || !/Show deals/.test(place)) fail('a Space with only deals gets no way from the plain view to its deals')
console.log('LIVE-3916: deals keep their own view')
