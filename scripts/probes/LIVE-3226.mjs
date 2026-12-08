#!/usr/bin/env node
// LIVE-3226 (funnel audit 2026-12-08): the beta join gives a new member a home region, so the Thursday
// "This week in <region>" email reaches them. On prod that day 1 member of 91 had a region (no code but the
// retired /onboarding wrote one), 17 members joined in 30 days and none RSVP'd to anything.
// Fails on the tree before: the join's induction write never touches nexus_region_id.
import { existsSync, readFileSync } from 'node:fs'
const bad = []
const rule = 'lib/onboarding/home-region.ts'
if (!existsSync(rule)) bad.push('no home-region rule')
else {
  const r = readFileSync(rule, 'utf8')
  if (!/export function pickHomeRegion\(/.test(r) || !/export const LAUNCH_HOME_REGION_SLUG = '/.test(r)) bad.push('the rule does not pick a launch region')
  if (!existsSync('lib/onboarding/home-region.test.ts')) bad.push('the rule has no test')
}
const join = readFileSync('app/join/(induction)/actions.ts', 'utf8')
if (!/pickHomeRegion\(location,/.test(join)) bad.push('the join does not resolve a home region')
if (!/update\(\{ nexus_region_id: regionId \}\)[^\n]*\.is\('nexus_region_id', null\)/.test(join)) bad.push('the join does not fill a blank home region (and only a blank one)')
if (bad.length) { console.error(`LIVE-3226 FAIL:\n - ${bad.join('\n - ')}`); process.exit(1) }
console.log('LIVE-3226 ok: the beta join fills a blank home region from the launch-market rule.')
