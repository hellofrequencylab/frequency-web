// EMAIL-143: let go, and the phone card. Fails when an email let go unanswered leaves no trace the owner can see,
// or when the owner's first yes no longer offers the one-time install / notifications card.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const approval = read('lib/spaces/drip-approval.ts')
const runner = read('lib/spaces/drip-runner.ts')
const body = read('app/(main)/spaces/[slug]/settings/automation/automation-body.tsx')
const list = read('components/spaces/automation/awaiting-approval.tsx')
const install = read('components/push/install.ts')
const bad = []
if (!/export function withLetGo\(/.test(approval) || !/export async function recentLetGo\(/.test(approval)) bad.push('a let-go email leaves no trace')
if (!/gate\.kind === 'expire' \? step\.step_order : null/.test(runner)) bad.push('the runner does not mark an expired email as let go')
if (!/let go this week because no one answered within 48/.test(body)) bad.push('the page does not say emails were let go')
if (!/if \(choice === 'send'\) announceApprovalYes\(\)/.test(list) || !/<ApprovalNudge \/>/.test(body)) bad.push('the first yes does not offer the phone card')
if (!/INSTALL_CONTEXTS: readonly NudgeContext\[\] = \[[^\]]*'approval'/.test(install)) bad.push('the install card is not allowed after a yes')
if (!read('lib/spaces/drip-approval.test.ts').includes('EMAIL-143')) bad.push('the EMAIL-143 test is missing')
if (bad.length) {
  console.error('EMAIL-143: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-143: emails let go unanswered are counted on the page, and the first yes offers the phone card')
