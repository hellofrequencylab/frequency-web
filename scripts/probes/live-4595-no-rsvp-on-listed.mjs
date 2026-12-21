#!/usr/bin/env node
// No RSVP door on an unclaimed listing or private claim draft (LIVE-4595). Question: does the event page
// still show an "RSVP" header button or an "RSVP" heading on an event its organizer has not claimed, which
// Daniel ruled takes no RSVP (LIVE-3252)? Exit 1 while either still shows.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const header = read('components/frequency/members/event/event-header.tsx')
const page = read('app/(main)/events/[slug]/event-member-page.tsx')
const join = read('components/widgets/events/event-join.tsx')
const f = []
if (!/input\.listed\)\s*return null/.test(header)) f.push('fqEventPrimaryAction still returns an RSVP action for a listed event')
if (!/listed:\s*listedForOrganizer/.test(page)) f.push('the event page does not tell the header action the event is listed')
if (!/joinListed:\s*listedForOrganizer/.test(page)) f.push('the event page does not mark the join box as listed')
if (!/if \(ctx\.joinListed\)/.test(join)) f.push('the event-join module still heads a listed box "RSVP"')
if (f.length) {
  console.log('FAIL LIVE-4595\n- ' + f.join('\n- '))
  process.exit(1)
}
console.log('PASS LIVE-4595: unclaimed listings and private drafts show no RSVP button or heading')
