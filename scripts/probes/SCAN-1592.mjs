#!/usr/bin/env node
// SCAN-1592: the space-drips stall alarm counts a step the send rules scheduled for later (once a day,
// daily or inbox cap, 72h spacing) as handled. Five false "cron.space-drips.stalled" errors 12-04..12-09
// were in-window passes where every due step was deliberately deferred.
import { readFileSync } from 'node:fs'
const runner = readFileSync('lib/spaces/drip-runner.ts', 'utf8')
const route = readFileSync('app/api/cron/space-drips/route.ts', 'utf8')
const bad = []
if (!/deferred: number/.test(runner)) bad.push('DripRunResult has no deferred count')
if (!/if \(outcome\.scheduled\) deferred\+\+/.test(runner)) bad.push('the runner does not count scheduled waits')
if ((runner.match(/scheduled: true/g) || []).length < 7) bad.push('not every rule-scheduled wait is marked scheduled')
if (!/result\.deferred/.test(route)) bad.push('the alarm does not count deferred steps as handled')
if (bad.length) { console.error('SCAN-1592: ' + bad.join('; ')); process.exit(1) }
console.log('SCAN-1592: ok')
