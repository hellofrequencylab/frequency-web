// EMAIL-166: one Sequences builder (plan 4.5, screens D6 / P7). Fails when a sequence cannot be opened top to bottom
// behind its switch, or when the builder does not show what starts it, the waits, the emails and the stop rules.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []
const body = read('app/(main)/spaces/[slug]/settings/automation/automation-body.tsx')
if (!/envFlag\('SEQUENCES_BUILDER_ENABLED'\)/.test(body) || !/<SequenceBuilder /.test(body)) bad.push('no builder behind its switch')
const flow = read('lib/spaces/sequence-flow.ts')
for (const w of ['export function buildSequenceFlow', 'export function waitLabel', 'Stops when they reply']) if (!flow.includes(w)) bad.push(`flow has no ${w}`)
if (!/sequenceId: ruleSequenceId/.test(read('lib/spaces/automation.ts'))) bad.push('rules do not say which sequence they start')
const ui = read('components/spaces/automation/sequence-builder.tsx')
for (const w of ['Add an email', 'Sends as', 'Newsletter', 'Personal', 'Pause']) if (!ui.includes(w)) bad.push(`builder has no ${w}`)
if (!/^SEQUENCES_BUILDER_ENABLED=$/m.test(read('.env.example'))) bad.push('SEQUENCES_BUILDER_ENABLED is not in .env.example')
if (bad.length) {
  console.error('EMAIL-166: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-166: one Sequences builder, top to bottom, behind its switch')
