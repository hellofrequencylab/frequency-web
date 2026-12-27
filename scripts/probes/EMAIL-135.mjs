// EMAIL-135: Autopilot event follow-ups reach the event's guests. Fails when an event starter is sent on the
// marketing bar, which skips every guest who never opted into a newsletter (nearly all of them).
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const starters = read('lib/spaces/autopilot-starters.ts')
const runner = read('lib/spaces/drip-runner.ts')
const bad = []
if (!/export function starterSendLane\(/.test(starters)) bad.push('no send lane for starters')
if (!/\{ topic: 'events', lane: 'event_host' \}/.test(starters)) bad.push('event starters do not use the event host lane')
if (!/\.\.\.starterSendLane\(autopilotStarter\(kind\), row\.context\)/.test(runner)) bad.push('the runner does not send starters on their lane')
if (!read('lib/spaces/autopilot-starters.test.ts').includes('EMAIL-135')) bad.push('the EMAIL-135 test is missing')
if (bad.length) {
  console.error('EMAIL-135: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-135: Autopilot event follow-ups go as the host to the event\'s own guests (ADR-1040)')
