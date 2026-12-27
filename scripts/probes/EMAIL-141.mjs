// EMAIL-141: Waiting for your OK reaches the owner. Fails when emails a pass starts holding for the owner's OK no
// longer become one push and bell row per Space, or the push shows the recipient's address on the lock screen, or
// the notice no longer opens the waiting list.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const runner = read('lib/spaces/drip-runner.ts')
const copy = read('lib/spaces/approval-notice-copy.ts')
const notice = read('lib/spaces/approval-notice.ts')
const registry = read('lib/notifications/registry.ts')
const body = read('app/(main)/spaces/[slug]/settings/automation/automation-body.tsx')
const bad = []
if (!/newlyWaiting\.set\(row\.space_id, list\)/.test(runner)) bad.push('a fresh hold is not collected per Space')
if (!/if \(newlyWaiting\.size > 0 && envFlag\('SPACE_AUTOPILOT_ENABLED'\)\) await notifyApprovalsWaiting\(newlyWaiting\)/.test(runner)) bad.push('the pass does not send one notice per Space behind the switch')
if (!/routeNotification\('space\.approval'/.test(notice)) bad.push('the notice skips the router (and the owner switches)')
if (!/'space\.approval': \{\n\s+event: 'space\.approval',\n\s+category: 'lifecycle',\n\s+channels: \['inapp', 'push'\]/.test(registry)) bad.push('the registry row is missing or changed channels')
if (/waiting\[0\]\.to/.test(copy.slice(copy.indexOf('export function approvalNoticeCopy'), copy.indexOf('export function approvalBellBody')))) bad.push('the push shows an address')
if (!/<section id="waiting"/.test(body) || !/settings\/automation#waiting/.test(notice)) bad.push('the notice does not open the waiting list')
if (!read('lib/spaces/approval-notice-copy.test.ts').includes('EMAIL-141')) bad.push('the EMAIL-141 test is missing')
if (bad.length) {
  console.error('EMAIL-141: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-141: a Space owner gets one push and bell row when emails start waiting for their OK')
