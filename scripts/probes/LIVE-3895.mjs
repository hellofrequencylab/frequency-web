#!/usr/bin/env node
// LIVE-3895 (owner 2026-12-15: "timeline views"). Pins the consequence on the Projects page: Timeline is a
// layout beside List, Board and Cards, it draws each project as a bar on its own days (or the run read off
// its dates and to-dos), it zooms and steps, and a bar dragged along it moves the project's days.
import { existsSync, readFileSync } from 'node:fs'

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const place = read('app/(main)/spaces/[slug]/settings/plans/plans-place.tsx')
const page = read('app/(main)/spaces/[slug]/settings/plans/page.tsx')
const pure = read('lib/calendar/plans-place.ts')
const model = read('lib/work-views/timeline.ts')
const draw = read('components/work-views/timeline.tsx')
const bars = read('lib/calendar/project-bars.ts')
const bad = []

if (!/PLANS_VIEWS = \[[^\]]*'timeline'[^\]]*\]/.test(pure)) bad.push('Timeline is not a Projects view')
for (const fn of ['timelineWindow', 'shiftTimeline', 'timelineBar', 'timelineTicks', 'dragDays', 'movedDays']) {
  if (!new RegExp(`export function ${fn}\\(`).test(model)) bad.push(`the timeline model has no ${fn}`)
}
if (!/TIMELINE_ZOOMS = \['weeks', 'month', 'quarter'\]/.test(model)) bad.push('the Timeline has no week, month and quarter zoom')
if (!/export function projectRuns\(/.test(bars) || !/projectRuns\(ownPlans, loaded\.suite\.todayKey, ownData\)/.test(page)) bad.push('the page does not hand the Timeline each project\'s run of days')
if (!/<Timeline\s/.test(place) || !/view === 'timeline'/.test(place)) bad.push('the Projects page draws no Timeline')
if (!/onPointerDown=\{down\}/.test(draw) || !/onMove\?\.\(row\.id, delta\)/.test(draw)) bad.push('a bar cannot be dragged to move its days')
if (!/!row\.derived/.test(draw)) bad.push('a bar whose days were only read can be dragged as if someone set them')
if (!/await setProjectSchedule\(slug, id, \{ \.\.\.next, status: card\.status \}\)/.test(place)) bad.push('a dragged bar does not save the project\'s new days')
if (!/data-timeline-today/.test(draw) || !/No dates yet/.test(draw)) bad.push('the Timeline does not mark today or say which work has no dates')

if (bad.length) {
  console.error(`LIVE-3895 FAIL\n - ${bad.join('\n - ')}`)
  process.exit(1)
}
console.log('LIVE-3895 ok')
