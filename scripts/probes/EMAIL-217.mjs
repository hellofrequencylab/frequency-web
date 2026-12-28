// EMAIL-217: Autopilot and the emails waiting for your OK live in the Email app (canvas S2, S4b, S4c). Fails when
// the app has no Autopilot screen or no per-email Look before sending, when its answers skip the gated approval
// actions, or when Home, Results, the approval push or the bell still open the old Automation page. Also keeps
// EMAIL-141's notice checks (one push and bell row per Space, behind the switch, through the router).
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const route = read('app/(main)/spaces/[slug]/email/[...path]/page.tsx')
const loaders = read('app/(main)/spaces/[slug]/email/_routes/autopilot.tsx')
const ui = read('components/frequency/email/autopilot.tsx')
const notice = read('lib/spaces/approval-notice.ts')
const runner = read('lib/spaces/drip-runner.ts')
const bad = []
if (!/head === 'autopilot'/.test(route) || !/<EmailAutopilotOne slug=\{slug\} id=\{id\} \/>/.test(route)) bad.push('the app has no Autopilot address')
if (!/loadAutopilotScreen\(app\.space\.id, app\.space\.type\)/.test(loaders) || !/loadWaitingOne\(app\.space\.id, id\)/.test(loaders)) bad.push('the screens do not read this Space')
if (!/Waiting for your OK/.test(ui) || !/answerDripApproval\(spaceId, slug, enrollmentId, choice\)/.test(ui) || !/undoDripApproval\(/.test(ui)) bad.push('the waiting list does not answer through the gated actions')
if (!/setAutopilotRow\(spaceId, slug, row\.sequenceIds, next\)/.test(ui) || !/setAutopilotMode\(spaceId, slug, mode\)/.test(ui)) bad.push('Autopilot switches or mode skip the gated actions')
if (!/Let these send on their own\?/.test(ui) || !/if \(ownOpen\) setAsking\(true\)/.test(ui)) bad.push('Send on its own is not asked once, behind its switch')
if (!/This one let go\./.test(ui) || !/Change the words/.test(ui)) bad.push('Look before sending (S4b / S4c) is missing')
if (!/email\/autopilot\/\$\{waiting\[0\]\.enrollmentId\}/.test(notice) || /settings\/automation/.test(notice)) bad.push('the push still opens the old Automation page')
if (!/space_approvals: \(\{ slug \}\) => `\/spaces\/\$\{slug\}\/email\/autopilot`/.test(read('lib/spaces/notice-href.ts'))) bad.push('the bell still opens the old Automation page')
if (!/href: `\/spaces\/\$\{slug\}\/email\/autopilot`/.test(read('components/frequency/email/home.tsx'))) bad.push('Home still opens the old Automation page')
if (!/href: `\/spaces\/\$\{slug\}\/email\/autopilot`/.test(read('lib/spaces/email-results-core.ts'))) bad.push('Results still opens the old Automation page')
if (!/routeNotification\('space\.approval'/.test(notice)) bad.push('the notice skips the router (and the owner switches)')
if (!/if \(newlyWaiting\.size > 0 && envFlag\('SPACE_AUTOPILOT_ENABLED'\)\) await notifyApprovalsWaiting\(newlyWaiting\)/.test(runner)) bad.push('the pass does not send one notice per Space behind the switch')
if (!/<section id="waiting"/.test(read('app/(main)/spaces/[slug]/settings/automation/automation-body.tsx')) && existsSync('app/(main)/spaces/[slug]/settings/automation/automation-body.tsx')) bad.push('the old page lost its waiting list before it retires')
if (bad.length) {
  console.error('EMAIL-217: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-217: Autopilot and Waiting for your OK open in the Email app')
