#!/usr/bin/env node
// LIVE-3434. Consequence: a GUEST who taps "Yes, I made it" lands on the join door that returns them to the
// event, not on a cached "this event has ended" page that ignores ?made_it=1.
import { readFileSync } from 'node:fs'

const src = readFileSync('app/api/events/made-it/route.ts', 'utf8')
if (!/if \(!row\.profile_id\) \{\s*return NextResponse\.redirect\(new URL\(`\/join\?next=\$\{encodeURIComponent\(`\/events\/\$\{ev\.slug\}`\)\}`/.test(src)) {
  console.error('LIVE-3434 FAIL\n  a guest seat still lands on the static event page after "Yes, I made it"')
  process.exit(1)
}
console.log('LIVE-3434 ok: a guest who made it is invited in and brought back to the event')
