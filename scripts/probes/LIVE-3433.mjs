#!/usr/bin/env node
// LIVE-3433. Consequence: a guest who RSVPs on a QR invite (/rsvp/<token>) is sent on to the event's own page
// (date, calendar file, join door) when a stranger may open it, instead of the home page.
import { readFileSync } from 'node:fs'

const page = readFileSync('app/(marketing)/rsvp/[token]/page.tsx', 'utf8')
const form = readFileSync('components/frequency/site/pages/funnel/rsvp-form.tsx', 'utf8')
const bad = []
if (!/eventHref: ev\.slug && \(ev\.visibility === 'public' \|\| ev\.visibility === 'unlisted'\)/.test(page)) bad.push('the invite page does not resolve the public event link')
if (!/<FrequencyRsvpForm token=\{token\} eventHref=\{invite\.eventHref\}/.test(page)) bad.push('the form is not handed the event link')
if (!/eventHref \? \{ href: eventHref, label: 'See the event' \}/.test(form)) bad.push('the done state still ends on the home page')
if (bad.length) {
  console.error(`LIVE-3433 FAIL\n  ${bad.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-3433 ok: a QR invite RSVP ends on the event page')
