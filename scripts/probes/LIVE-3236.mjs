#!/usr/bin/env node
// LIVE-3236 (funnel audit 2026-12-08): a guest who RSVPs is asked to join with a reason, and a guest who
// does join gets a home region from the seat they claimed. On prod that day 10 of the last 15 RSVPs were
// guests, the receipt and the day-after note both carried "Set up your account" with no reason to, none
// joined, and a guest joining through /sign-in would have had no region for the Thursday email.
// Fails on the tree before: no guest-home-region step, and the old reason lines.
import { existsSync, readFileSync } from 'node:fs'
const bad = []
const step = 'lib/events/guest-home-region.ts'
if (!existsSync(step)) bad.push('no guest home region step')
else {
  const r = readFileSync(step, 'utf8')
  if (!/export async function setHomeRegionFromClaimedSeats\(/.test(r)) bad.push('the step is not exported')
  if (!/LAUNCH_HOME_REGION_SLUG/.test(r)) bad.push('the step does not use the one launch region rule')
  if (!/\.is\('nexus_region_id', null\)/.test(r)) bad.push('the step could replace a region a member already has')
  if (!existsSync('lib/events/guest-home-region.test.ts')) bad.push('the step has no test')
}
const post = readFileSync('lib/auth/post-sign-in.ts', 'utf8')
if (!/await setHomeRegionFromClaimedSeats\(/.test(post)) bad.push('sign-in does not run the step after the seat claim')
const email = readFileSync('lib/email.ts', 'utf8')
if (/Keep your event plans in one account/.test(email) || /Want this in one place\?/.test(email)) bad.push('a guest email still asks for an account without a reason')
if ((email.match(/Want more like this\? Join free with this same address/g) ?? []).length < 2) bad.push('the receipt and the day-after note do not both give the reason to join')
if (bad.length) { console.error(`LIVE-3236 FAIL:\n - ${bad.join('\n - ')}`); process.exit(1) }
console.log('LIVE-3236 ok: guest emails give a reason to join, and a guest who joins gets a home region.')
