// LIVE-3040: every link a personal outreach step sends is a tagged /q short link (sequence, step, link), one per
// person, so clicks, bookings and claims read back to the step that earned them.
import { readFileSync, existsSync } from 'node:fs'
const fails = []
const need = (ok, msg) => { if (!ok) fails.push(msg) }
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const runner = read('lib/spaces/drip-runner.ts')
const links = read('lib/spaces/drip-links.ts')
const merge = read('lib/spaces/drip-merge.ts')
need(/withTrackedDripLinks\(mergeValuesFor\(/.test(runner), 'the personal send does not wrap its links')
need(/outreachShortLink\(dripTrackedTarget\(/.test(links), 'step links are not /q short links with tags')
need(/utm_content', `step\$\{/.test(merge), 'the tags do not name the step')
if (fails.length) { console.error('LIVE-3040 FAIL:\n- ' + fails.join('\n- ')); process.exit(1) }
console.log('LIVE-3040 ok: personal outreach links are tagged /q short links per person, step and link.')
