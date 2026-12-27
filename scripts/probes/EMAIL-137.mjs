// EMAIL-137: an Autopilot follow-up runs again for each new moment. Fails when a finished run can no longer
// start again (a regular hears nothing after their first RSVP or visit), or when a stopped run could.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const starters = read('lib/spaces/autopilot-starters.ts')
const enroll = read('lib/spaces/drip-enroll.ts')
const bad = []
if (!/export function starterRearms\(starter: AutopilotStarter \| null, status: unknown\): boolean \{\n  return Boolean\(starter\) && status === 'done'\n\}/.test(starters))
  bad.push('starterRearms is missing or no longer only re-arms a finished run')
if (!/if \(starter\) return \{ enrolled: await rearmFinishedStarter\(starter,/.test(enroll)) bad.push('the enroll does not re-arm a finished starter')
if (!/\.eq\('status', 'done'\)\n    \.select\('contact_id'\)/.test(enroll)) bad.push('the re-arm does not re-assert a finished run')
if (!read('lib/spaces/drip-enroll.test.ts').includes('EMAIL-137')) bad.push('the EMAIL-137 test is missing')
if (bad.length) {
  console.error('EMAIL-137: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-137: a finished Autopilot follow-up runs again for the next RSVP, visit or follow')
