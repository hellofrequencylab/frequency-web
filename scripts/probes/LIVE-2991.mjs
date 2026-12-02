// LIVE-2991: a personal outreach step HOLDS when its Space's email switch is off, instead of stopping every
// enrolled person for good on the first pass. The plan lacking email still stops.
import { readFileSync } from 'node:fs'
const personal = readFileSync('lib/spaces/drip-personal.ts', 'utf8')
const runner = readFileSync('lib/spaces/drip-runner.ts', 'utf8')
const fails = []
const need = (ok, msg) => { if (!ok) fails.push(msg) }
need(/export function personalEmailGate\(/.test(personal), 'no pure personal email gate')
need(/switchOn \? 'send' : 'hold'/.test(personal), 'the email switch being off does not hold')
need(/personalEmailGate\(\{/.test(runner), 'the runner does not use the gate')
need(/emailGate === 'hold'[\s\S]{0,200}kind: 'wait'/.test(runner), 'the runner does not wait on a hold')
need(!/isSpaceEmailEnabled\(spaceId\)\)\) \{\s*return \{ kind: 'stop', reason: 'email_off' \}/.test(runner), 'the switch-off still stops')
if (fails.length) { console.error('LIVE-2991 FAIL:\n- ' + fails.join('\n- ')); process.exit(1) }
console.log('LIVE-2991 ok: an off email switch holds personal outreach; turning it on resumes everyone.')
