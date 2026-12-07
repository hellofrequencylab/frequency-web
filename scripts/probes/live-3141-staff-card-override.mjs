// LIVE-3141: platform staff can write a card past the Crew and Space team checks on the CyberUnicorn
// console, and every override is logged (Daniel 2026-12-07, Conscious Copper Armory card).
import { readFileSync } from 'node:fs'

const bad = []
const store = readFileSync('lib/devices/store.ts', 'utf8')
const actions = readFileSync('lib/devices/actions.ts', 'utf8')
const consoleUi = readFileSync('components/spaces/loyalty/cyberunicorn-console.tsx', 'utf8')
if (!/if \(!override\) return \{ ok: false, reason: 'not_crew' \}/.test(store)) bad.push('the Crew check cannot be overridden')
if (!/if \(!override\) return \{ ok: false, reason: 'not_space_staff' \}/.test(store)) bad.push('the Space team check cannot be overridden')
if (!/action: 'member_card\.staff_override'/.test(store)) bad.push('an override is not written to the admin audit log')
if (!/issueCardFromConsole\(kind, scope, handle, rawOverride === true\)/.test(actions)) bad.push('the console action does not pass the override')
if (!/program\(true\)/.test(consoleUi) || !/Write it anyway/.test(consoleUi)) bad.push('the console offers no "Write it anyway"')
if (bad.length) {
  console.error('LIVE-3141: ' + bad.join('; '))
  process.exit(1)
}
console.log('LIVE-3141: staff can override the Crew and Space team card checks, logged')
