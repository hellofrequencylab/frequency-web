#!/usr/bin/env node
// LIVE-3511 (owner 2026-12-11, user flow fix 2): on the signed-out Feed, Going and Go open the event's own seat form
// (email only, no account). Fails on the tree before: both were buttons the join overlay swallowed, so the visitor
// got "Join the movement" and lost the event, while guests made 4 of the 7 RSVPs in the 14 days to 2026-12-11.
import { readFileSync } from 'node:fs'
const planner = readFileSync('components/frequency/members/feed/planner.tsx', 'utf8')
const anon = readFileSync('components/frequency/members/feed/anon-feed-body.tsx', 'utf8')
const bad = []
if (!/showWhy=\{false\} guest \/>/.test(anon)) bad.push('the signed-out Feed does not draw its planner as a guest')
if (!/guest \? \(\s*<div className="fa-actions">[\s\S]*?href=\{`\/events\/\$\{hero\.slug\}#rsvp`\}/.test(planner)) bad.push('the guest hero Going does not open the seat form')
if (!/guest \? \(\s*<a className="btn" href=\{`\/events\/\$\{e\.slug\}#rsvp`\}>/.test(planner)) bad.push('a guest Go in Near you does not open the seat form')
const gate = readFileSync('lib/feed/join-gate.ts', 'utf8')
if (!gate.includes(String.raw`/^\/events\/(?!new(?:\/|$))[^/]+$/`)) bad.push('the join overlay no longer lets an event page through')
if (bad.length) { console.error(`LIVE-3511 FAIL:\n - ${bad.join('\n - ')}`); process.exit(1) }
console.log('LIVE-3511 ok: a signed-out Going opens the event seat form, not the join wall.')
