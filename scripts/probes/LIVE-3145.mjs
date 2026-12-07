// LIVE-3145: the CyberUnicorn console says WHY its staff gate refused. 2026-12-07 Daniel (janitor) was
// told "Only Frequency staff can program tags." with the console open: the gate also fails when the
// sign-in behind the open page ran out or a "view as" preview strips the staff axis. Every console
// action that used to hard-code the staff-only line now asks consoleStaffRefusal for the real reason.
import { existsSync, readFileSync } from 'node:fs'

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const failures = []
const store = read('lib/devices/store.ts')
if (!/export async function consoleStaffRefusal\(/.test(store)) failures.push('no consoleStaffRefusal in lib/devices/store.ts')
if (!/sign-in ran out/.test(store) || !/view as/.test(store) || !/getRealCallerWebRole\(\)/.test(store)) failures.push('the refusal does not name an expired sign-in and a view-as preview')
for (const f of ['lib/devices/tag-actions.ts', 'lib/devices/actions.ts', 'lib/devices/relay-actions.ts', 'lib/devices/log-actions.ts', 'lib/member-cards/staff-actions.ts']) {
  const src = read(f)
  if (/fail\('Only Frequency staff can (program tags|program badges|write cards|set up a scanner here|change card links|send a device log|drive a CyberUnicorn over the internet)\.'\)/.test(src)) failures.push(`${f} still hard-codes the staff-only line`)
  if (!/consoleStaffRefusal\(/.test(src)) failures.push(`${f} does not use consoleStaffRefusal`)
}
if (failures.length) {
  console.error('LIVE-3145: ' + failures.join('; '))
  process.exit(1)
}
console.log('ok: CyberUnicorn console refusals name the real reason')
