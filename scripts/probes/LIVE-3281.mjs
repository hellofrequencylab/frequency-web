#!/usr/bin/env node
// LIVE-3281 (owner 2026-12-09, feed rethink: "Consider the right rail as well... organizing [settings and features]
// there to take pressure off the feed"). The rail is the "you" layer: Your week first (one line when empty), Home
// base with one-tap change, the owner's post-Publish setup folded to one line that opens to the one list, and on the
// Feed a "Your feed" panel holding search, the Story lens and feed settings. Fails on 5b0349a1, where the rail led
// with the full 28-step setup box and had no Home base or Your feed panel.
import { existsSync, readFileSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const rail = read('components/frequency/members/shell/right-rail.tsx')
const you = read('components/frequency/members/shell/rail-you.tsx')
const bad = []
const open = rail.slice(rail.indexOf('export function FrequencyRightRail('), rail.indexOf('// ── The phone copy'))
const at = (s) => open.indexOf(s)
if (at('<YourWeekPanel') < 0 || at('<YourWeekPanel') > at('<GetStartedPanel')) bad.push('Your week does not lead the rail ahead of setup')
if (!/<YourWeekPanel profileId=\{profileId\} stats=\{stats\} empty \/>/.test(open) || !/Nothing planned yet/.test(rail)) bad.push('an empty week is not one line with a way in')
if (at('<HomeBasePanel') < 0) bad.push('the rail has no Home base panel')
if (!/export async function HomeBasePanel/.test(you) || !/\/settings#location/.test(you)) bad.push('Home base does not link to the location setting')
if (!/if \(published\) return <SetupLine profileId=\{profileId\} \/>/.test(rail)) bad.push('the post-Publish setup box is not folded to one line')
if (!/shortPlace\(profile\.home_label\)/.test(you) || !/home_label/.test(read('lib/auth.ts'))) bad.push('Home base shows "Your area" instead of the pinned home\'s own label (home_label)')
if (!/<details className="fqm-rp fqm-setup"/.test(you) || !/<LaunchGetStartedBox sections=\{sections\}/.test(you)) bad.push('the one-line setup does not open to the one list')
if (!/\{onFeed && <TuneFeedPanel \/>\}/.test(open) || !/\/search\?tab=posts/.test(you) || !/\/feed\?sort=story/.test(you)) bad.push('the Feed has no Your feed panel with search and the Story lens')
if (!/\{!onFeed && \(\s*<Suspense fallback=\{null\}>\s*<GoalsPanel/.test(open)) bad.push('Today’s goals still repeats the Feed’s check-in on /feed')
if (bad.length) { console.error(`LIVE-3281 FAIL:\n - ${bad.join('\n - ')}`); process.exit(1) }
console.log('LIVE-3281 ok: the right rail is the you layer: week, home base, folded setup, people, and Your feed.')
