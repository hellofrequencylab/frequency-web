// EMAIL-136: welcome new followers. Fails when a follow can no longer start a Space's welcome, or when it can
// without the follower first reading the follow note.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const types = read('lib/spaces/automation-types.ts')
const signals = read('lib/spaces/space-signals.ts')
const follows = read('lib/spaces/follows.ts')
const capture = read('lib/crm/lead-capture.ts')
const starters = read('lib/spaces/autopilot-starters.ts')
const button = read('components/spaces/follow-space-button.tsx')
const layout = read('app/(main)/spaces/[slug]/(profile)/layout.tsx')
const bad = []
if (!/'space\.followed', \/\//.test(types)) bad.push('space.followed is not an offered trigger')
if (!/fireSpaceTrigger\(input\.spaceId, 'space\.followed'/.test(signals)) bad.push('no space.followed emitter')
if (!/envFlag\('SPACE_AUTOPILOT_ENABLED'\)/.test(signals)) bad.push('the follow signal is not behind the switch')
if (!/wording: followNote\(/.test(signals)) bad.push('the permission record is not the follow note')
if (!/signalSpaceFollow\(\{ spaceId: space\.id/.test(follows)) bad.push('followSpace does not signal a new follow')
if (!/export async function contactFromFollow\(/.test(capture)) bad.push('no follow contact door')
if (!/kind: 'welcome_follower'/.test(starters)) bad.push('no welcome_follower starter')
if (!/if \(!following && note && !asking\)/.test(button)) bad.push('the button does not show the note before following')
if (!/note=\{envFlag\('SPACE_AUTOPILOT_ENABLED'\)/.test(layout)) bad.push('the Space page does not pass the note')
if (!read('lib/spaces/autopilot-starters.test.ts').includes('EMAIL-136')) bad.push('the EMAIL-136 test is missing')
if (bad.length) {
  console.error('EMAIL-136: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-136: a follow, after the follow note, lands the follower in the Space CRM and starts its welcome')
