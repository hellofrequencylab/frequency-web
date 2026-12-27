// EMAIL-132: Ask me first. Fails when a Space sequence can no longer hold each email for the owner's OK: the column
// is gone, the runner does not ask the gate before sending, or the owner has nowhere to answer.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const mig = read('supabase/migrations/20270404190000_space_drip_ask_me_first.sql')
const gate = read('lib/spaces/drip-approval.ts')
const runner = read('lib/spaces/drip-runner.ts')
const body = read('app/(main)/spaces/[slug]/settings/automation/automation-body.tsx')
const panel = read('components/spaces/automation/sequences-panel.tsx')
const bad = []
if (!/add column if not exists approval_mode text not null default 'auto'/.test(mig)) bad.push('no approval_mode column (default auto)')
if (!/export function approvalGate\(/.test(gate)) bad.push('no approval gate')
if (!/APPROVAL_WAIT_MS = 48 \* 3_600_000/.test(gate)) bad.push('the 48 hour pass-by is gone')
const gateAt = runner.indexOf('approvalGate(seqMode.approvalMode')
const personalAt = runner.indexOf("if (seqMode.mode === 'personal') {\n        const ctx")
const campaignAt = runner.indexOf('await sendSpaceCampaignSystem(row.space_id')
if (gateAt < 0) bad.push('the runner never asks the gate')
else if (gateAt > personalAt || gateAt > campaignAt) bad.push('the gate runs after a send path')
if (!/'mode, from_name, daily_cap, enabled, approval_mode'/.test(runner)) bad.push('the runner does not read approval_mode')
if (!/listAwaitingApproval\(space\.id\)/.test(body) || !/<AwaitingApproval /.test(body)) bad.push('the console does not list emails waiting for an OK')
if (!/setSpaceSequenceApproval\(/.test(panel)) bad.push('no way to turn Ask me first on')
if (!read('lib/spaces/drip-approval.test.ts').includes('EMAIL-132')) bad.push('the EMAIL-132 test is missing')
if (bad.length) {
  console.error('EMAIL-132: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-132: ask-first sequences hold each email until the owner says Send or Skip (48 hours, then it passes by)')
