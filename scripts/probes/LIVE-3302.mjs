#!/usr/bin/env node
// LIVE-3302 (owner card 2026-12-09: "Host and next meetup instead" of a tiny count). The member
// Circle page follows the same rule as the indexes: under the small-count floor it never prints a
// head count, in the header line or beside "Who's here".
import { readFileSync } from 'node:fs'

const r = (p) => readFileSync(p, 'utf8')
const bad = []
const layout = r('app/(main)/circles/[slug]/(circle)/layout.tsx')
if (!/member_count < SMALL_COUNT_FLOOR && 'Just getting started'/.test(layout) || !/\.slice\(circle\.member_count < SMALL_COUNT_FLOOR \? 1 : 0\)/.test(layout)) bad.push('the Circle header prints a tiny member count')
if (/member_count === 1 \? 'member' : 'members'/.test(layout)) bad.push('the Circle header still has the "1 member" line')
if (!/memberCount >= SMALL_COUNT_FLOOR && <span className="t2">\{memberCount\}<\/span>/.test(r('components/frequency/members/circle/circle-shell.tsx'))) bad.push('"Who\'s here" prints a tiny count')
if (bad.length) {
  console.error('LIVE-3302: ' + bad.join('; '))
  process.exit(1)
}
console.log('LIVE-3302: ok')
