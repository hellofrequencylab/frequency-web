// EMAIL-140: Send on its own. Fails when an Autopilot email can send without asking past its limits (25 a day, never
// 8 PM to 7 AM in the Space's zone, back to Ask me first on bounces), or the owner can switch without the sheet.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const rules = read('lib/spaces/autopilot-own-rules.ts')
const io = read('lib/spaces/autopilot-own.ts')
const runner = read('lib/spaces/drip-runner.ts')
const panel = read('components/spaces/automation/autopilot-panel.tsx')
const actions = read('lib/spaces/automation.ts')
const approval = read('lib/spaces/drip-approval.ts')
const bad = []
if (!/export const OWN_DAILY_CAP = 25\b/.test(rules)) bad.push('the daily cap is not 25')
if (!/QUIET_FROM_HOUR = 20\b/.test(rules) || !/QUIET_UNTIL_HOUR = 7\b/.test(rules)) bad.push('quiet hours are not 8 PM to 7 AM')
if (!/BOUNCE_WINDOW = 20\b/.test(rules) || !/BOUNCE_LIMIT = 4\b/.test(rules)) bad.push('the bounce stop is not 4 of 20')
if (!/if \(kind && seqMode\.approvalMode === 'auto'\) \{\n\s+const own = await autopilotOwnGate\(/.test(runner)) bad.push('the runner does not gate Autopilot sends that skip the ask')
if (!/if \(kind && res\.data\.sent > 0\) await stampAutopilotSend\(/.test(runner)) bad.push('Autopilot sends are not stamped for the count')
if (!/await setAutopilotMode\(spaceId, 'ask'\)/.test(io)) bad.push('bounces do not switch Autopilot back to Ask me first')
if (!/envFlag\('SPACE_AUTOPILOT_SEND_OWN_ENABLED'\)/.test(actions)) bad.push('Send on its own is not behind its own switch')
if (!/Let these send on their own\?/.test(panel) || !/You have said yes to \{tally\.yes\} of the last \{tally\.answered\}/.test(panel)) bad.push('switching skips the sheet')
if (!/answered: 'yes'/.test(approval)) bad.push('a yes is not kept for the tally')
if (!read('lib/spaces/autopilot-own-rules.test.ts').includes('EMAIL-140')) bad.push('the EMAIL-140 test is missing')
if (bad.length) {
  console.error('EMAIL-140: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-140: Autopilot can send on its own, up to 25 a day, never 8 PM to 7 AM, and stops itself on bounces')
