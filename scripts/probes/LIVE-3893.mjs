#!/usr/bin/env node
// LIVE-3893 (owner 2026-12-15: "card views, Kanban views... easy assignment of tasks"). Pins the consequence
// on the Projects page: the Board groups by status, owner or type from the same view bar, a card dragged to
// a status or a person takes it, and Cards is a layout of its own.
import { existsSync, readFileSync } from 'node:fs'

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const place = read('app/(main)/spaces/[slug]/settings/plans/plans-place.tsx')
const pure = read('lib/calendar/plans-place.ts')
const view = read('lib/work-views/view.ts')
const bad = []

if (!/PLANS_VIEWS = \['list', 'board', 'cards', (?:'timeline', )?'messages'\]/.test(pure)) bad.push('Cards is not a Projects view')
if (!/export function plansDefaultGroup\(/.test(pure) || !/export function plansGroups\(/.test(pure)) bad.push('the Board has no grouping of its own to fall back to')
if (!/defaultGroup: WorkGroup = DEFAULT_WORK_VIEW\.group\): WorkView/.test(view)) bad.push('a layout cannot have its own plain grouping in the address')
if (!/data-cards-view/.test(place)) bad.push('the Projects page draws no Cards layout')
if (!/work\.group === 'owner'\s*\n\s*\? \[\s*\n\s*\.\.\.team\.map/.test(place)) bad.push('the Board by owner has no column for a teammate with no projects, so nothing can be dragged to them')
if (!/onDropCard\?: \(cardId: string, columnKey: string\) => void/.test(place) || !/draggable=\{Boolean\(onDropCard\)\}/.test(place)) bad.push('a Board card cannot be dragged to another column')
if (!/await setProjectStatus\(slug, cardId, columnKey\) : await setProjectOwner\(slug, cardId, columnKey\)/.test(place)) bad.push('a dropped card does not take its new status or owner')
if (!/groups=\{plansGroups\(view\)\} defaultGroup=\{plansDefaultGroup\(view\)\}/.test(place)) bad.push('the view bar does not offer Group and Sort on the Board and Cards')

if (bad.length) {
  console.error(`LIVE-3893 FAIL\n - ${bad.join('\n - ')}`)
  process.exit(1)
}
console.log('LIVE-3893 ok')
