#!/usr/bin/env node
// SCAN-1595: the Feed help article describes the rail the Feed really shows (#6081/#6083 moved stats and
// Today's goals out of the Feed's rail and added Home base and Your feed).
import { readFileSync } from 'node:fs'
const s = readFileSync('content/help/getting-started/your-feed.md', 'utf8')
const bad = []
if (/right column carries your stats/.test(s)) bad.push('says the rail carries stats on the Feed')
if (/right column[^\n]*Today's goals/.test(s)) bad.push("says the Feed's rail carries Today's goals")
if (!/\*\*Home base\*\*/.test(s) || !/\*\*Your feed\*\*/.test(s)) bad.push('does not name Home base and Your feed')
if (bad.length) { console.error('SCAN-1595: ' + bad.join('; ')); process.exit(1) }
console.log('SCAN-1595: ok')
