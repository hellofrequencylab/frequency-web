#!/usr/bin/env node
// LIVE-3844 (live walk 2026-12-14 of the pages shipped that day): two breaks seen on production.
//   1. Profile links on the Team pages and Dashboards went to /members/<handle> and /u/<handle>. Neither route exists
//      (404); a member profile lives at /people/<handle>.
//   2. Stat tiles on Money, Weekly check-in and Budget printed dollars with cents in the big numeral, which the
//      tile breaks mid-figure ("$159.2" over "4") at desktop and phone widths. The tile now shows whole dollars
//      (tileDollars); the exact figure stays in the tables and sentences.
//
//   node scripts/probes/live-3844-staff-pages-live-walk.mjs
import { readFileSync } from 'node:fs'

const read = (f) => readFileSync(f, 'utf8')
const bad = []

const PROFILE_LINK_FILES = [
  'app/(main)/admin/team/page.tsx',
  'app/(main)/admin/team/person/[id]/page.tsx',
  'app/(main)/team/people/[id]/page.tsx',
  'app/(main)/admin/dashboards/page.tsx',
  'app/(main)/admin/build-access/page.tsx',
]
for (const f of PROFILE_LINK_FILES) {
  const s = read(f)
  if (/href=\{`\/(members|u)\/\$\{/.test(s)) bad.push(`${f}: a profile link still goes to /members/ or /u/ (404)`)
  if (!/href=\{`\/people\/\$\{/.test(s)) bad.push(`${f}: no /people/<handle> profile link`)
}

const core = read('lib/ops/money-core.ts')
if (!/export function tileDollars\(/.test(core)) bad.push('lib/ops/money-core.ts: no tileDollars')
const money = read('app/(main)/admin/money/page.tsx')
if (!/value=\{tileDollars\(mrr\.mrrCents\)\}/.test(money)) bad.push('Money: the MRR tile still prints cents')
if (!/value=\{tileDollars\(thisMonth\.netCents\)\}/.test(money)) bad.push('Money: the net tile still prints cents')
const budget = read('app/(main)/admin/budget/page.tsx')
if ((budget.match(/tileDollars\(/g) || []).length < 4) bad.push('Budget: the four tiles do not all use tileDollars')
const checkin = read('lib/ops/check-in-core.ts')
if (!/key === 'mrrCents' \? tileDollars\(value\)/.test(checkin)) bad.push('Weekly check-in: the MRR tile still prints cents')

if (bad.length) {
  console.error(`LIVE-3844 FAIL\n- ${bad.join('\n- ')}`)
  process.exit(1)
}
console.log('LIVE-3844 ok: profile links go to /people/<handle>; money tiles show whole dollars')
