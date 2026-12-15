#!/usr/bin/env node
// LIVE-3886 (owner 2026-12-15: "I want to be able to see different views... I want there to be controls
// everywhere... minimal control sets and maximum ease of use"). Pins the consequence on the Projects page:
// one view bar (Group, whose, status, Sort) whose choices live in the address, a List that regroups and
// reorders by it, and a row whose status changes in place.
import { existsSync, readFileSync } from 'node:fs'

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const view = read('lib/work-views/view.ts')
const bar = read('components/work-views/view-bar.tsx')
const place = read('app/(main)/spaces/[slug]/settings/plans/plans-place.tsx')
const href = read('lib/calendar/plans-place.ts')
const page = read('app/(main)/spaces/[slug]/settings/plans/page.tsx')
const bad = []

for (const fn of ['parseWorkView', 'workViewQuery', 'matchesWorkView', 'sortWorkRows', 'groupWorkRows']) {
  if (!new RegExp(`export function ${fn}[(<]`).test(view)) bad.push(`the view engine has no ${fn}`)
}
// Re-pinned by LIVE-3960 (build brief, step 3): the List also groups by due week and label, between owner and nothing.
if (!/PROJECT_WORK_GROUPS = \['type', 'status', 'owner', [^\]]*'none'\]/.test(view)) bad.push('the List cannot group by type, status, owner or nothing')
if (!/data-view-bar/.test(bar) || (bar.match(/<Select/g) ?? []).length < 4) bad.push('the view bar does not carry Group, whose, status and Sort')
if (!/<ViewBar view=\{work\}/.test(place)) bad.push('the Projects page draws no view bar')
if (!/workViewQuery\(opts\.work[,)]/.test(href)) bad.push("the view bar's choices do not ride in the page address")
if (!/matchesWorkView\(/.test(place)) bad.push('the who and status filters do not narrow the projects')
if (!/data-custom-list/.test(place) || !/groupWorkRows\(/.test(place)) bad.push('the List does not regroup by the view bar')
if (!/aria-label=\{`Status of \$\{card\.title\}`\}/.test(place)) bad.push('a List row cannot change its status in place')
if (!/viewerId=\{viewerProfileId\}\s*\n\s*\/>/.test(page)) bad.push('the page does not tell the view bar who is looking, so Mine means nobody')

if (bad.length) {
  console.error(`LIVE-3886 FAIL\n - ${bad.join('\n - ')}`)
  process.exit(1)
}
console.log('LIVE-3886 ok')
