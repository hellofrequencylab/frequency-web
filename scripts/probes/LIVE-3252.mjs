#!/usr/bin/env node
// LIVE-3252 (owner 2026-12-08, after an organizer wrote "This isn't something I authorized"): outreach about an
// event Frequency listed is consent-first. The note says plainly we listed it and asks; it never says "I put your
// X on it". The listing says who put it up, runs no RSVP for someone else's (often paid) event, links to the real
// page, and the organizer can take it down in one tap with no account. Do-not-contact covers a whole domain, and
// a note about a past or taken-down event is held. Fails on the tree before: none of that exists.
import { existsSync, readFileSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []
const copy = read('lib/crm/founder-outreach-copy.ts') + read('lib/crm/deal-email-templates.ts') + read('lib/crm/outreach-voice-examples.ts')
if (/I put (?:your|it|them)\b/.test(copy)) bad.push('outreach copy still says "I put your X on it"')
if (!/Is that okay\? Here's exactly what it shows, and you can take it down in one tap: \{\{claim_link\}\}/.test(read('lib/crm/founder-outreach-copy.ts')))
  bad.push('the listed-event note does not ask and offer the one-tap take-down')
const check = read('lib/email-studio/send-check.ts')
if (!/block\('consent'/.test(check)) bad.push('the send check has no consent rule')
if (!/we put their event up as a favor/.test(read('lib/crm/first-touch-check.ts')))
  bad.push('the first-touch check does not refuse "I put your X on it"')
if (!/export function suppressionKeys\(/.test(read('lib/suppression.ts')) || !/\.in\('email', suppressionKeys\(addr\)\)/.test(read('lib/suppression.ts')))
  bad.push('suppression does not honor a whole-domain do-not-contact row')
const core = read('lib/crm/deal-enroll-core.ts')
if (!/'event_passed'/.test(core) || !/'event_removed'/.test(core)) bad.push('the enroll gate does not hold past or taken-down events')
if (!/starts_at, removed_at/.test(read('lib/crm/deal-enroll.ts'))) bad.push('the enroll reader does not load the event date and removal')
const io = read('lib/events/listing-consent-io.ts')
if (!/export async function answerListing\(/.test(io) || !/removed_reason: 'organizer_request'/.test(io)) bad.push('no one-tap take-down by token')
const page = read('app/(main)/events/[slug]/event-member-page.tsx')
if (!/listedForOrganizer \? listedJoin : joinActions/.test(page)) bad.push('a listed-for-them event still runs the RSVP box')
if (!/<ListingAnswerButtons token=/.test(page)) bad.push('the claim banner has no Take it down')
const box = read('components/events/listed-for-organizer.tsx')
if (!/Listed by Frequency, not the organizer/.test(box) || !/rel="noopener noreferrer nofollow"/.test(box)) bad.push('the listing does not say who listed it or link out to the real page')
if (!/state === 'declined'/.test(read('app/events/claim/[token]/page.tsx'))) bad.push('a taken-down link does not say it is down')
for (const t of ['lib/events/listing-consent.test.ts']) if (!existsSync(t)) bad.push(`missing ${t}`)
if (bad.length) { console.error(`LIVE-3252 FAIL:\n - ${bad.join('\n - ')}`); process.exit(1) }
console.log('LIVE-3252 ok: listed-event outreach is consent-first, labelled, and one tap to take down.')
