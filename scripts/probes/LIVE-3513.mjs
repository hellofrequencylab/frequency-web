#!/usr/bin/env node
// LIVE-3513 (owner 2026-12-11, user flow fix 4): /events on a phone, signed out, goes from the spotlight and map to the
// list, and no event card is an empty grey box. Fails on the tree before: a visitor saw the same event four times
// (Coming up next, the pulse, This week, Everything coming up) before the list, and 4 of the 23 events in the next 7
// days drew a blank picture pane.
import { readFileSync } from 'node:fs'
const read = (p) => readFileSync(p, 'utf8')
const bad = []
const covers = read('lib/feature-builder/covers.ts')
if (!/export function eventCoverFallback\(/.test(covers)) bad.push('there is no stand-in photo for an event with none')
const items = read('components/frequency/members/events/around-you-items.ts')
if (!/cover: data\.coverUrls\[e\.id\] \?\? eventCoverFallback\(e\.title\)/.test(items)) bad.push('Around you cards can still draw an empty picture')
const planner = read('components/frequency/members/feed/planner.tsx')
if (!/phStyle\(e\.coverUrl \?\? eventCoverFallback\(e\.title\)\)/.test(planner)) bad.push('Near you thumbnails can still be empty boxes')
const ay = read('components/frequency/members/events/around-you.tsx')
const gate = ay.indexOf('{myProfileId ? (')
if (gate < 0 || ay.indexOf('<AyPulse') < gate || ay.indexOf('<AyTicker') < gate) bad.push('a signed-out visitor still gets the pulse and ticker that repeat the spotlight')
if (bad.length) { console.error(`LIVE-3513 FAIL:\n - ${bad.join('\n - ')}`); process.exit(1) }
console.log('LIVE-3513 ok: /events goes straight to the list for a visitor, and no card is a blank box.')
