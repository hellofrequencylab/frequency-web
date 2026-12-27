// EMAIL-139: the Autopilot page. Fails when a Space owner can no longer see their Autopilot follow-ups as rows with a
// switch and a preview, or an existing Space can no longer opt in, or the page shows without the switch.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const body = read('app/(main)/spaces/[slug]/settings/automation/automation-body.tsx')
const panel = read('components/spaces/automation/autopilot-panel.tsx')
const page = read('lib/spaces/autopilot-page.ts')
const actions = read('lib/spaces/automation.ts')
const bad = []
if (!/envFlag\('SPACE_AUTOPILOT_ENABLED'\) && space\.type !== 'root' \? await loadAutopilot\(space\.id\)/.test(body)) bad.push('the page does not load Autopilot behind the switch')
if (!/<AutopilotPanel spaceId=\{space\.id\}/.test(body)) bad.push('the Automation page does not show the panel')
if (!/<Switch checked=\{on\}/.test(panel) || !/label=\{`Preview \$\{row\.title\}`\}/.test(panel)) bad.push('a row lost its switch or preview')
if (!/'Turn on Autopilot'/.test(panel)) bad.push('an existing Space cannot opt in')
if (!/provisionAutopilotStarters\(spaceId, \{ createdBy: profileId, facts: await readStarterFacts\(spaceId\) \}\)/.test(actions)) bad.push('opting in does not fit the starters to the Space')
if (!/\.not\('autopilot_kind', 'is', null\)\n    return !error/.test(page)) bad.push('a row switch can move a sequence that is not Autopilot')
if (!read('lib/spaces/autopilot-rows.test.ts').includes('EMAIL-139')) bad.push('the EMAIL-139 test is missing')
if (bad.length) {
  console.error('EMAIL-139: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-139: Space owners see their Autopilot follow-ups as rows with a switch and a preview, and existing Spaces can opt in')
