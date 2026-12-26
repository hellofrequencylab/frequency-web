// EMAIL-134: Autopilot starters. Fails when a new Space can no longer start with its event and booking
// follow-ups in Ask me first, timed to the moment, behind its switch.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const starters = read('lib/spaces/autopilot-starters.ts')
const prov = read('lib/spaces/autopilot-provision.ts')
const enroll = read('lib/spaces/drip-enroll.ts')
const create = read('lib/spaces/provision.ts')
const merge = read('lib/spaces/drip-merge.ts')
const bad = []
for (const k of ['event_confirm', 'event_reminder', 'event_thanks', 'booking_followup']) {
  if (!starters.includes(`kind: '${k}'`)) bad.push(`no ${k} starter`)
}
if (!/export function starterRunAt\(/.test(starters)) bad.push('starters are not timed to the moment')
if (!/approval_mode: 'ask'/.test(prov)) bad.push('starters are not created in Ask me first')
if (!/envFlag\('SPACE_AUTOPILOT_ENABLED'\)/.test(prov)) bad.push('no SPACE_AUTOPILOT_ENABLED switch')
if (!/starterRunAt\(starter, await readStarterMoment\(/.test(enroll)) bad.push('enroll does not time a starter')
if (!/provisionAutopilotStarters\(spaceId/.test(create)) bad.push('createSpace does not give a new Space its starters')
if (!merge.includes("'service_name',")) bad.push('no service_name merge field')
if (!/^SPACE_AUTOPILOT_ENABLED=$/m.test(read('.env.example'))) bad.push('switch missing from .env.example')
if (!read('docs/RUNBOOKS.md').includes('### Space Autopilot switch (EMAIL-134)')) bad.push('no runbook gate')
if (!read('lib/spaces/autopilot-starters.test.ts').includes('EMAIL-134')) bad.push('the EMAIL-134 test is missing')
if (bad.length) {
  console.error('EMAIL-134: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-134: new Spaces start with 4 follow-ups in Ask me first, timed to the event or booking, behind SPACE_AUTOPILOT_ENABLED')
