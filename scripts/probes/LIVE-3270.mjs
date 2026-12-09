#!/usr/bin/env node
// LIVE-3270 (owner 2026-12-08, beta usability plan step 1): a new member's first screen asks for one small choice.
// A member who has never said Going gets "Pick one thing this week" at the top of the Feed, offering only events
// that take an RSVP, and the first-run checklist leads with the Event, photo last. Fails on the tree before: the
// hero sat under the stats box and shortcuts for everyone, offered Going on unclaimed listings, and the checklist
// led with the photo.
import { existsSync, readFileSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []
const home = read('lib/feed/frequency-home.ts')
if (!/hasGoing: \(historyR\.data \?\? \[\]\)\.length > 0/.test(home)) bad.push('the Feed loader does not say whether the member has ever said Going')
if (!/takesRsvp: !postedOnBehalf\(e\)/.test(home)) bad.push('the Feed loader does not mark unclaimed listings as taking no RSVP')
const planner = read('components/frequency/members/feed/planner.tsx')
if (!/'Pick one thing this week'/.test(planner)) bad.push('the hero never asks a first-week member to pick one thing')
if (!/e\.takesRsvp !== false && \(e\.myStatus == null/.test(planner)) bad.push('the hero can offer Going on an unclaimed listing')
const body = read('components/frequency/members/feed/feed-body.tsx')
if (!/place="first"/.test(body) || !/if \(\(place === 'first'\) !== firstWeek\) return null/.test(body)) bad.push('the first-week hero is not placed at the top of the Feed')
const steps = read('lib/onboarding/steps.ts')
if (!/DEFAULT_ONBOARDING_ORDER: readonly OnboardingStepKey\[\] = \[\s*'event',\s*'circle',\s*'identity',\s*'host',\s*'avatar',\s*\]/.test(steps)) bad.push('the checklist does not lead with the Event and end with the photo')
if (bad.length) { console.error(`LIVE-3270 FAIL:\n - ${bad.join('\n - ')}`); process.exit(1) }
console.log('LIVE-3270 ok: a first-week member is asked to pick one thing this week, first.')
