#!/usr/bin/env node
// LIVE-3514 (owner 2026-12-11, user flow fix 5): an event nobody has RSVPed to yet says who hosts it (or that it is
// open to everyone), never "Be the first". Fails on the tree before: 22 of the 23 public events in the week to
// 2026-12-18 had no RSVP, so the Feed, the events spotlight and every event card read "Be the first".
import { readFileSync } from 'node:fs'
const read = (p) => readFileSync(p, 'utf8')
const bad = []
const rank = read('lib/feed/home-rank.ts')
if (!/host \? `Hosted by \$\{host\}` : 'Open to everyone'/.test(rank) || /Be the first to say you’re going/.test(rank)) bad.push('the Feed line for an event with no RSVP is not the host')
const planner = read('components/frequency/members/feed/planner.tsx')
if ((planner.match(/\.goingCount, (hero|e)\.live, (hero|e)\.hostName\)/g) ?? []).length < 2) bad.push('the Feed does not pass the host to its going line')
if (/'Be the first'/.test(read('components/frequency/members/events/around-you.tsx'))) bad.push('the events spotlight still says Be the first')
if (/: 'Be the first'/.test(read('components/events/event-card.tsx'))) bad.push('event cards still say Be the first')
if (/: 'Be the first'/.test(read('components/frequency/members/events/event-card.tsx'))) bad.push('the /events list cards still say Be the first')
if (bad.length) { console.error(`LIVE-3514 FAIL:\n - ${bad.join('\n - ')}`); process.exit(1) }
console.log('LIVE-3514 ok: an event with no RSVP yet names its host or reads open to everyone.')
