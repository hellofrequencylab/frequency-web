#!/usr/bin/env node
// LIVE-3644 (owner 2026-12-11, "take out any extra stuff"): /walkthrough said 15 minutes / video call / link in your
// confirmation as chips, then the booking card beside them said the same three things. The chips are cut.
import { readFileSync } from 'node:fs'
const body = readFileSync('components/frequency/site/pages/funnel/frequency-walkthrough.tsx', 'utf8')
if (/className="fwk-facts"/.test(body)) { console.error('LIVE-3644 FAIL: /walkthrough still repeats the booking card facts as chips'); process.exit(1) }
console.log('LIVE-3644 ok: /walkthrough says the call facts once, on the booking card.')
