// EMAIL-167: the one condition step in a sequence (plan 4.5, screens D6 / P7). Fails when a step cannot be a
// condition, when the runner sends it instead of branching on an RSVP, or when the builder cannot add one.
import { readFileSync, existsSync, readdirSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []
const mig = readdirSync('supabase/migrations').find((f) => f.endsWith('_space_drip_condition_step.sql'))
if (!mig || !/add column if not exists kind text not null default 'email'/.test(read(`supabase/migrations/${mig}`))) bad.push('no step kind column')
const runner = read('lib/spaces/drip-runner.ts')
if (!/step\.kind === 'condition'/.test(runner) || !/rsvpedSinceEnroll\(/.test(runner) || !/conditionTarget\(enabled, step, yes\)/.test(runner)) bad.push('the runner does not branch on a condition')
if (!/export function conditionTarget/.test(read('lib/spaces/drip-condition.ts'))) bad.push('no condition target')
if (!/export async function addSequenceCondition/.test(read('lib/spaces/automation.ts'))) bad.push('no way to add a condition')
if (!read('components/spaces/automation/sequence-builder.tsx').includes('Add a check: if they RSVP')) bad.push('the builder cannot add a check')
if (bad.length) {
  console.error('EMAIL-167: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-167: a sequence can branch once on an RSVP, and the runner sends nothing for the check')
