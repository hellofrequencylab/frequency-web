#!/usr/bin/env node
// SCAN-1623: the answer-engine copy no longer says a Space opens "with Crew" (owner ruling 2026-12-14, LIVE-3812:
// Spaces stay free, Crew backs the work). The home FAQ and /llms.txt both read lib/marketing/quick-answers.ts.
import { readFileSync } from 'node:fs'

const bad = []
const qa = readFileSync('lib/marketing/quick-answers.ts', 'utf8')
const llms = readFileSync('app/llms.txt/route.ts', 'utf8')
if (/open a Space with Crew/i.test(qa)) bad.push('the quick answers still open a Space with Crew')
if (!/Hosts start a Circle free, or open a Space free/.test(qa)) bad.push('the quick answers do not say a Space opens free')
if (/run it on Crew/i.test(llms)) bad.push('/llms.txt still says a Space runs on Crew')
if (!/grows a Space on Frequency: open it free, sell on Business/.test(llms)) bad.push('/llms.txt /spaces line does not say a Space opens free')
if (bad.length) {
  console.error(`SCAN-1623: ${bad.length} gap(s):\n- ${bad.join('\n- ')}`)
  process.exit(1)
}
console.log('SCAN-1623: the answer-engine copy says a Space opens free.')
