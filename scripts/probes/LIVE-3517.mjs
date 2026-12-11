#!/usr/bin/env node
// LIVE-3517 (owner 2026-12-11, user flow fix 8): the signed-out Feed's join box uses the same words as every other join
// box ("Join free"). Fails on the tree before: it said "Join the movement", a third label beside "Join the beta" and
// "Join free" for the same one action.
import { readFileSync } from 'node:fs'
const gate = readFileSync('components/frequency/members/feed/anon-join-gate.tsx', 'utf8')
const chat = readFileSync('components/frequency/members/event/public-event-chat.tsx', 'utf8')
const bad = []
if (!/joinLabel="Join free"/.test(gate) || /joinLabel="Join the movement"/.test(gate)) bad.push('the Feed join box does not say Join free')
if (!/joinLabel="Join free"/.test(chat)) bad.push('the event join box no longer says Join free, so the words no longer match')
if (bad.length) { console.error(`LIVE-3517 FAIL:\n - ${bad.join('\n - ')}`); process.exit(1) }
console.log('LIVE-3517 ok: the Feed and event join boxes both say Join free.')
