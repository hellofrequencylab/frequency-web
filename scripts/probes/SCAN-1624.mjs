#!/usr/bin/env node
// SCAN-1624: /llms.txt tells an assistant where a business starts: every open builder (from the catalog), the
// walkthrough, and the Founding Year while it is open.
import { readFileSync } from 'node:fs'

const bad = []
const llms = readFileSync('app/llms.txt/route.ts', 'utf8')
if (!/function startSection\(/.test(llms)) bad.push('/llms.txt has no Start your business section')
if (!/\.\.\.startSection\(\),/.test(llms)) bad.push('the Start your business section is not in the corpus')
if (!/LAUNCH_BUSINESS, OPEN_FEATURES \} from '@\/lib\/feature-builder\/catalog'/.test(llms)) bad.push('the section does not read the builder catalog')
if (!/foundingYearOpen\(now\) \? \[`- \[Founding Year\]/.test(llms)) bad.push('the section does not name the Founding Year while it is open')
if (!/CREATOR_CALL_URL/.test(llms)) bad.push('the section does not link the walkthrough')
if (bad.length) {
  console.error(`SCAN-1624: ${bad.length} gap(s):\n- ${bad.join('\n- ')}`)
  process.exit(1)
}
console.log('SCAN-1624: /llms.txt names every builder, the walkthrough and the Founding Year.')
