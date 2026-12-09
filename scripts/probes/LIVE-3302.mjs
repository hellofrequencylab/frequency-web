#!/usr/bin/env node
// LIVE-3302 (owner 2026-12-09, "run through all our analytics and clean things up"): GA4 key events match the real
// funnels. A walkthrough booking and an event claim are their own tracked events, and a server mirror that was handed
// the visitor's own `_ga` identity joins that browser session (RSVPs used to land as sourceless new users).
// Fails on ce52acc2, where neither event existed and track() dropped opts.gaIdentity outside signup and lead capture.
import { existsSync, readFileSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const events = read('lib/analytics/events.ts')
const track = read('lib/analytics/track.ts')
const deal = read('lib/crm/creator-deal.ts')
const claim = read('app/events/claim/[token]/actions.ts')
const bad = []
if (!/name: 'walkthrough\.booked'/.test(events)) bad.push('walkthrough.booked is not a tracked event')
if (!/name: 'event\.claimed'/.test(events)) bad.push('event.claimed is not a tracked event')
if (!/track\('walkthrough\.booked'[\s\S]{0,200}idempotencyKey: `walkthrough\.booked:\$\{bookingId\}`/.test(deal)) bad.push('a walkthrough booking does not record walkthrough.booked once per booking')
if (!/track\('event\.claimed'[\s\S]{0,160}gaIdentity/.test(claim)) bad.push('a claim does not record event.claimed with the browser identity')
if (!/browser\?\.clientId/.test(track) || !/browser\?\.sessionId/.test(track)) bad.push('the generic GA mirror still ignores opts.gaIdentity')
if (bad.length) { console.error(`LIVE-3302 FAIL:\n - ${bad.join('\n - ')}`); process.exit(1) }
console.log('LIVE-3302 ok: walkthrough bookings and claims are GA4 events and server mirrors join the browser session.')
