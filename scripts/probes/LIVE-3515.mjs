#!/usr/bin/env node
// LIVE-3515 (owner 2026-12-11, user flow fix 6): a visitor's "what's on" doors all open the public calendar
// (/discover/events, the page the home button opens), and that page stops telling them they must sign up to RSVP.
// Fails on the tree before: the signed-out Feed sent "See the rest of the week" to the member /events page, and the
// public calendar said "Sign up to RSVP" although a guest saves a seat with an email and no account.
import { readFileSync } from 'node:fs'
const read = (p) => readFileSync(p, 'utf8')
const bad = []
if (!/href=\{guest \? '\/discover\/events' : '\/events'\}/.test(read('components/frequency/members/feed/planner.tsx'))) bad.push('the signed-out Feed still sends the rest of the week to the member events page')
const dx = read('components/frequency/site/pages/discover/frequency-discover-events.tsx')
if (/Sign up to RSVP/.test(dx) || !/no account needed/.test(dx)) bad.push('the public calendar still says you must sign up to RSVP')
if (!/happening: '\/discover\/events'/.test(read('components/frequency/site/pages/shared/links.ts'))) bad.push('the home button no longer opens the public calendar')
if (bad.length) { console.error(`LIVE-3515 FAIL:\n - ${bad.join('\n - ')}`); process.exit(1) }
console.log('LIVE-3515 ok: a visitor\'s what\'s-on doors open the one public calendar, which says a seat needs no account.')
