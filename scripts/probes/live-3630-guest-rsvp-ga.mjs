// LIVE-3630: a signed-out guest's RSVP reaches Google as the `event_rsvp` key event (Google Ads imports it), joined
// to the visitor's own _ga session, on both guest doors (the event page form and the /rsvp/<token> share page).
// Before: a guest seat wrote only a `generate_lead`, so the attendee ads' RSVPs never counted as RSVPs.
import { readFileSync } from 'node:fs'

const tele = readFileSync('lib/analytics/rsvp-telemetry.ts', 'utf8')
const guest = readFileSync('app/(main)/events/guest-rsvp-actions.ts', 'utf8')
const share = readFileSync('app/(marketing)/rsvp/[token]/actions.ts', 'utf8')
const fails = []

const fn = tele.slice(tele.indexOf('export async function recordGuestRsvpConversion'))
if (!fn.startsWith('export async function recordGuestRsvpConversion')) fails.push('telemetry: no recordGuestRsvpConversion')
else {
  if (!/readGaIdentity\(\)/.test(fn) || !/if \(!identity\) return/.test(fn)) fails.push('telemetry: not gated on the visitor _ga identity')
  if (!/requestGoogleAllowed\(\)/.test(fn)) fails.push('telemetry: not gated on request consent')
  if (!/sendGa4Event\('event\.rsvp'/.test(fn)) fails.push('telemetry: does not send event.rsvp (GA event_rsvp)')
}
const lead = guest.indexOf('THE LEAD, BESIDE THE SEAT')
const call = guest.indexOf('await recordGuestRsvpConversion(input.eventId)')
const written = guest.indexOf("rpc('capture_guest_rsvp'")
if (call < 0) fails.push('event page guest door: conversion not recorded')
else if (!(written < call && call < lead)) fails.push('event page guest door: conversion not after the seat write')
if (!/await recordGuestRsvpConversion\(invite\.eventId\)/.test(share)) fails.push('share page guest door: conversion not recorded')

if (fails.length) {
  console.error('LIVE-3630 FAIL\n- ' + fails.join('\n- '))
  process.exit(1)
}
console.log('LIVE-3630 ok: guest RSVPs send event_rsvp to GA4 on both doors')
