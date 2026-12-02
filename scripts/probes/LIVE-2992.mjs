// LIVE-2992: founder outreach from the Frequency Space sends as "Daniel Tyack" on the founder lane, not as the
// @frequency Space profile, and does not wait on that Space's email switch. Its unsubscribe page names Daniel.
import { readFileSync } from 'node:fs'
const runner = readFileSync('lib/spaces/drip-runner.ts', 'utf8')
const page = readFileSync('app/unsubscribe/page.tsx', 'utf8')
const center = readFileSync('app/unsubscribe/preference-center.tsx', 'utf8')
const automation = readFileSync('lib/spaces/automation.ts', 'utf8')
const fails = []
const need = (ok, msg) => { if (!ok) fails.push(msg) }
need(/const founderLane = space\.slug === CREATOR_CALL_SPACE_SLUG/.test(runner), 'no founder lane in the runner')
need(/founderLane\s*\?\s*'send'\s*:\s*personalEmailGate\(/.test(runner), 'the founder lane still waits on the Space email switch')
need(/founderLane \? \(seq\.fromName \?\? FOUNDER_FROM_NAME\)/.test(runner), 'founder sends are not from Daniel Tyack')
need(/Notes from Daniel at Frequency/.test(page), 'founder unsubscribe page does not name Daniel')
need(/founder\?: boolean/.test(center), 'preference center has no founder wording')
need(/space\.slug !== CREATOR_CALL_SPACE_SLUG && !\(await isSpaceEmailEnabled/.test(automation), 'Automation still warns the founder lane is off')
need(/export function founderFromLine\(/.test(readFileSync('lib/spaces/drip-personal.ts', 'utf8')), 'no shared founder From line for the Deal drawer')
if (fails.length) { console.error('LIVE-2992 FAIL:\n- ' + fails.join('\n- ')); process.exit(1) }
console.log('LIVE-2992 ok: founder outreach sends as Daniel Tyack, independent of the Space email switch.')
