#!/usr/bin/env node
// LIVE-4036: on a phone the Timeline opens on one week and a held board card opens its move panel
// (Projects redesign build brief 2026-12-15, step 8). Exits 1 while the gap stands.
import { existsSync, readFileSync } from 'node:fs'

const root = new URL('../../', import.meta.url)
const code = (p) =>
  (existsSync(new URL(p, root)) ? readFileSync(new URL(p, root), 'utf8') : '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')

const f = []
const pure = code('lib/work-views/timeline.ts')
if (!/TIMELINE_ZOOM_CHOICES = \['week', \.\.\.TIMELINE_ZOOMS\]/.test(pure) || !/week: 7,/.test(pure)) f.push('the Timeline has no one-week zoom')
if (!/export function defaultTimelineZoom[(<]/.test(pure)) f.push('nothing says which zoom a phone opens on')
const line = code('components/work-views/timeline.tsx')
if (!/picked \?\? defaultTimelineZoom\(narrow\)/.test(line)) f.push('the Timeline opens on the same zoom on every screen')

const place = code('app/(main)/spaces/[slug]/settings/plans/plans-place.tsx')
if (!/e\.pointerType !== 'touch'/.test(place) || !/setTimeout\(\(\) => \{\s*held\.current = true\s*setShowQuick\(true\)/.test(place)) f.push('holding a board card with a finger does nothing')

if (!/narrow \? 'agenda' : 'month'/.test(code('lib/calendar/planner/suite-model.ts'))) f.push('the Calendar no longer opens on Agenda on a phone')

if (f.length) {
  console.error(`LIVE-4036 FAIL\n - ${f.join('\n - ')}`)
  process.exit(1)
}
console.log('LIVE-4036 ok')
