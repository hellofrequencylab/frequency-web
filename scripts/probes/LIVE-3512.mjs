#!/usr/bin/env node
// LIVE-3512 (owner 2026-12-11, user flow fix 3): a Space that just went live with nothing on its calendar is asked for
// its first event on the Spotlight's published screen. Fails on the tree before: 6 of the 10 Spaces made in the 14 days
// to 2026-12-11 had no event, and the published screen never asked for one.
import { existsSync, readFileSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const lib = read('lib/launch/first-event.ts')
const page = read('app/(main)/launch/step/[step]/published/page.tsx')
const bad = []
if (!/space\.owner_profile_id !== profileId\) return null/.test(lib)) bad.push('the ask is not limited to the owner\'s own Space')
if (!/space_id\.eq\.\$\{space\.id\},host_space_id\.eq\.\$\{space\.id\}/.test(lib) || !/\(count \?\? 0\) > 0\) return null/.test(lib)) bad.push('the ask does not stop once the Space has an event')
if (!/\/events\/new\?space=/.test(lib)) bad.push('the ask does not open the event form for this Space')
if (!/await firstEventAsk\(profileId, launch\.steps\.spotlight\?\.ref/.test(page) || !/Post your first event/.test(page)) bad.push('the published screen does not ask for the first event')
const next = read('components/frequency/site/pages/feature-builder/next-steps.tsx')
if (!/done === 'space' \? \[\.\.\.ring\.filter\(\(f\) => f\.id === 'event'\)/.test(next)) bad.push('a finished Create a Space does not offer Post Your Event first')
if (bad.length) { console.error(`LIVE-3512 FAIL:\n - ${bad.join('\n - ')}`); process.exit(1) }
console.log('LIVE-3512 ok: a new Space with no event is asked for its first one right after Go live.')
