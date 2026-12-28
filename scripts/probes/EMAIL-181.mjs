// EMAIL-181 (screen D6): the Sequence builder joins its steps with a line, shows the check as Yes and No, opens the
// picked email beside the flow and says how many people are in it.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []
const ui = read('components/spaces/automation/sequence-builder.tsx')
const flow = read('lib/spaces/sequence-flow.ts')
const body = read('app/(main)/spaces/[slug]/settings/automation/automation-body.tsx')
if (!/lg:grid-cols-\[minmax\(0,1fr\)_20rem\]/.test(ui) || !/<aside/.test(ui)) bad.push('no panel beside the flow')
if (!/waiting for this email/.test(ui) || !/'people'} in it/.test(ui)) bad.push('no people count')
if (!/Keep going/.test(ui)) bad.push('the check has no Yes and No tiles')
if (!/export function sequencePeople/.test(flow) || !/sequencePeople\(opened\.steps, positions\)/.test(body)) bad.push('people are not counted from the enrollments')
if (bad.length) {
  console.error('EMAIL-181: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-181: the Sequence builder follows D6')
