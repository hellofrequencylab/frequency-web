#!/usr/bin/env node
// LIVE-3680: the Feed's two Listing doors (Create menu, composer) follow the Classifieds switch
// (platform_flags marketplace_market_published). Parking Classifieds must not leave a door that
// bounces the visitor to /feed. Reads the wiring and runs the Create menu test, which renders the
// menu with the switch off and expects no /classifieds/new link.
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

const read = (f) => readFileSync(f, 'utf8')
const bad = []
const create = read('components/frequency/members/feed/create-quick-action.tsx')
if (!/showListing \? CREATE : CREATE\.filter/.test(create)) bad.push('the Create menu always shows Listing')
const islands = read('components/frequency/members/feed/islands.tsx')
if (!/\{showListing && \(\s*<Link href="\/classifieds\/new">/.test(islands)) bad.push('the composer always shows Listing')
const member = read('components/frequency/members/feed/feed-body.tsx')
if (!/browsableAreas\(\)\.then\(\(a\) => a\.includes\('market'\)\)/.test(member) || !/showListing=\{showListing\}/.test(member)) bad.push('the member Feed does not pass the Classifieds switch to the composer')
const anon = read('components/frequency/members/feed/anon-feed-body.tsx')
if (!/\(await marketplaceVisibility\(\)\)\.market/.test(anon) || !/<CreateButton showListing=\{showListing\} \/>/.test(anon)) bad.push('the signed-out Feed does not pass the Classifieds switch')
const test = 'components/frequency/members/feed/create-quick-action.test.tsx'
if (!read(test).includes("it('drops the Listing door while Classifieds is parked'")) bad.push('no test renders the menu with Classifieds parked')
if (bad.length) { console.error('LIVE-3680 FAIL:\n  ' + bad.join('\n  ')); process.exit(1) }
const run = spawnSync('pnpm', ['-s', 'vitest', 'run', test], { stdio: 'inherit' })
if (run.status !== 0) { console.error('LIVE-3680 FAIL: the Create menu test fails'); process.exit(1) }
console.log('LIVE-3680 ok: both Feed Listing doors follow the Classifieds switch')
