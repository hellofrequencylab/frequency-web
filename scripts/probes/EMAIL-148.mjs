// EMAIL-148: Autopilot's follow-ups never use a free Space's automation slot (owner card 2026-12-27).
// Fails when the active-automation meter counts Autopilot sequences, or when switching one on asks the meter.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const meters = read('lib/spaces/counted-meters.ts')
const automation = read('lib/spaces/automation.ts')
const bad = []
if (!/headCount\('space_drip_sequences', \(q\) => q\.eq\('space_id', spaceId\)\.eq\('enabled', true\)\.is\('autopilot_kind', null\)\)/.test(meters)) bad.push('the meter counts Autopilot follow-ups')
if (!/if \(enabled && !\(await isAutopilotSequence\(spaceId, id\)\)\) \{/.test(automation)) bad.push('switching an Autopilot follow-up on still asks the meter')
if (!read('lib/spaces/counted-meters.test.ts').includes('EMAIL-148')) bad.push('the EMAIL-148 test is missing')
if (bad.length) {
  console.error('EMAIL-148: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-148: Autopilot follow-ups never use an automation slot')
