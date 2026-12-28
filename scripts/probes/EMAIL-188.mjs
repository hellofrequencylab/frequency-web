// EMAIL-188 (screen D6c): each email in a sequence shows what it did. The runner stamps every personal step's send,
// a tested core counts Sent, Clicked (no mail scanners) and Replied per step, and the builder shows them behind a switch.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []
const core = read('lib/spaces/sequence-step-stats.ts')
const runner = read('lib/spaces/drip-runner.ts')
const io = read('lib/spaces/automation.ts')
const ui = read('components/spaces/automation/sequence-builder.tsx')
const body = read('app/(main)/spaces/[slug]/settings/automation/automation-body.tsx')
if (!/step_sent: \{/.test(runner) || !/\[String\(step\.step_order\)\]: sentAt/.test(runner)) bad.push('the runner does not stamp each step send')
if (!/export function sequenceStepStats/.test(core) || !/isLikelyMailScannerClick/.test(core)) bad.push('no step stats core that drops scanner clicks')
if (!read('lib/spaces/sequence-step-stats.test.ts').includes('EMAIL-188')) bad.push('the core is not tested')
if (!/export async function listSequenceStepStats/.test(io)) bad.push('no step stats reader')
if (!/stepCardLine\(stats\?\.\[item\.stepId\]\)/.test(ui) || !/How it is doing/.test(ui)) bad.push('the builder does not show step results')
if (!/envFlag\('SEQUENCE_STEP_STATS_ENABLED'\)/.test(body) || !/^SEQUENCE_STEP_STATS_ENABLED=$/m.test(read('.env.example'))) bad.push('not behind its own switch')
if (bad.length) {
  console.error('EMAIL-188: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-188: each sequence email shows Sent, Clicked and Replied (D6c)')
