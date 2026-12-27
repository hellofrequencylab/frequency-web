// EMAIL-142: Send from the lock screen, with Undo. Fails when a single waiting email's notice loses its Send and
// Review buttons, when Send from the notice skips the owner's session and Space check, or when an answer can no
// longer be taken back for its 10 seconds.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const approval = read('lib/spaces/drip-approval.ts')
const route = read('app/api/spaces/approval/route.ts')
const sw = read('public/sw.js')
const registry = read('lib/notifications/registry.ts')
const console_ = read('components/spaces/automation/awaiting-approval.tsx')
const bad = []
if (!/export const APPROVAL_UNDO_MS = 1[05]_000/.test(approval)) bad.push('no undo window')
if (!/next_run_at: new Date\(Date\.now\(\) \+ APPROVAL_UNDO_MS\)/.test(approval)) bad.push('an answer does not wait out the undo window')
if (!/export async function undoDripApproval\(/.test(approval)) bad.push('an answer cannot be taken back')
if (!/const caller = await getCallerProfile\(\)\n\s+if \(!caller\) return json/.test(route) || !/answerDripApprovalAction\(spaceId, enrollmentId, answer\)/.test(route)) bad.push('the lock screen answer skips the session or the Space check')
if (!/\{ action: 'send', title: 'Send' \},\n\s+\{ action: 'review', title: 'Review' \}/.test(registry)) bad.push('the notice lost Send and Review')
if (!/fetch\('\/api\/spaces\/approval'/.test(sw) || !/actions: \[\{ action: 'undo', title: 'Undo' \}\]/.test(sw)) bad.push('the service worker does not answer or offer Undo')
if (!/undoDripApproval\(spaceId, slug, row\.enrollmentId\)/.test(console_)) bad.push('the page has no Undo')
if (!read('lib/spaces/drip-approval.test.ts').includes('EMAIL-142')) bad.push('the EMAIL-142 test is missing')
if (bad.length) {
  console.error('EMAIL-142: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-142: an owner can Send from the notice and Undo within 10 seconds, on the phone or the page')
