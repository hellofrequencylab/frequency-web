#!/usr/bin/env node
// LIVE-3271 (owner 2026-12-08, beta usability plan step 2): a new member who has not said Going hears from Daniel on
// day 1 and day 3 with what is on near them, through the one send gate, the cap and a claim. Fails on the tree before:
// nothing reached a new member between the welcome and the Thursday list.
import { existsSync, readFileSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []
const pure = read('lib/lifecycle/member-comeback.ts')
if (!/export function memberComebackDue\(/.test(pure)) bad.push('no due rule for the day-1 and day-3 notes')
if (!/if \(input\.hasGoing\) return null/.test(pure)) bad.push('the notes do not stop on the first Going')
if (!/Daniel Tyack<br>Founder/.test(pure)) bad.push('the notes are not signed by Daniel')
const io = read('lib/lifecycle/member-comeback-io.ts')
if (!/resolveSendGate\(m\.id, 'email', 'lifecycle'/.test(io)) bad.push('the send skips the one send gate')
if (!/reserveLifecycleSend\(/.test(io) || !/cron_run_markers'\)\.insert\(\{ key \}\)/.test(io)) bad.push('the send is not capped and claimed first')
if (!/sendMemberComebacks\(/.test(read('app/api/cron/lifecycle-triggers/route.ts'))) bad.push('no cron runs the notes')
if (!/kind: 'member_comeback'/.test(read('lib/lifecycle/registry.ts'))) bad.push('the notes are not in the lifecycle registry')
if (!existsSync('lib/lifecycle/member-comeback.test.ts')) bad.push('missing lib/lifecycle/member-comeback.test.ts')
if (bad.length) { console.error(`LIVE-3271 FAIL:\n - ${bad.join('\n - ')}`); process.exit(1) }
console.log('LIVE-3271 ok: new members get a day-1 and day-3 note until their first Going.')
