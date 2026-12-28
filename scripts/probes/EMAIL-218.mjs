// EMAIL-218: Review's "Needs approval" state (canvas D5d / P6d) and the approver row in Settings Safety (D9). Fails
// when a writer who cannot approve a Frequency email is offered Send instead of "Ask ... to approve", when asking
// does more than put it on ready (ready never sends), when approvers are not told or Home does not list it for them,
// or when Settings stops naming who approves.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const review = read('components/frequency/email/review.tsx')
const actions = read('lib/spaces/email-editor-actions.ts')
const campaigns = read('lib/spaces/campaigns.ts')
const platform = read('lib/spaces/platform-email.ts')
const bad = []
if (!/const gate = await approverGate\(\)\n\s+if \(gate\.ok\) return null/.test(platform)) bad.push('an approver is asked to ask')
if (!/askApprovalWords\(approval\.approvers/.test(review) || !/requestSpaceEmailApproval\(spaceId, slug, id,/.test(review)) bad.push('Review does not ask for approval')
if (!/\.update\(\{ approval_status: 'ready' \}\)[\s\S]{0,120}\.eq\('status', 'draft'\)/.test(campaigns)) bad.push('asking does more than move a draft to ready')
if (!/const gate = await writerGate\(\)[\s\S]{0,400}isPlatformSpace\(spaceId\)/.test(actions.slice(actions.indexOf('export async function requestSpaceEmailApproval')))) bad.push('asking skips the writer gate or the root Space check')
if (!/routeNotification\('space\.notice'[\s\S]{0,300}type: 'space_email_approval'/.test(actions)) bad.push('approvers are not told')
if (!/listCampaignsAwaitingApproval\(spaceId\)/.test(read('lib/spaces/email-home.ts')) || !/needs your approval/.test(read('components/frequency/email/home.tsx'))) bad.push('Home does not list emails waiting for approval')
if (!/Someone approves before an email goes out/.test(read('components/frequency/email/settings.tsx'))) bad.push('Settings Safety does not name who approves')
if (!read('lib/spaces/platform-email-core.test.ts').includes('EMAIL-218')) bad.push('the EMAIL-218 test is missing')
if (bad.length) {
  console.error('EMAIL-218: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-218: a writer who cannot approve asks, and nothing sends until an approver does')
