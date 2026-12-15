#!/usr/bin/env node
// SCAN-1627: the What's happening lede says what the pages really show: the town on the list, the address on the
// event page unless the host hides it (lib/events/visible-location.ts).
import { readFileSync } from 'node:fs'

const page = readFileSync('components/frequency/site/pages/discover/frequency-discover-events.tsx', 'utf8')
const bad = []
if (/Public pages show the town only/.test(page)) bad.push('the lede still promises the town only on every public page')
if (!/const PRIVACY_LINE = 'Listings show the town\. The event page has the address, unless the host keeps it for people who RSVP\.'/.test(page)) bad.push('the lede does not say where the address shows')
if (!/if \(ev\.hide_address === true\) return cityLine\(ev\)/.test(readFileSync('lib/events/visible-location.ts', 'utf8'))) bad.push('hide_address no longer narrows the event page to the town; re-check the line')
if (bad.length) {
  console.error(`SCAN-1627: ${bad.length} gap(s):\n- ${bad.join('\n- ')}`)
  process.exit(1)
}
console.log('SCAN-1627: the What is happening lede matches what the list and the event page show.')
