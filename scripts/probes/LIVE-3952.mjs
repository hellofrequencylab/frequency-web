// LIVE-3952 probe: the Space has a To-dos screen, a to-do can be Doing, and Doing counts as open.
import { existsSync, readFileSync } from 'node:fs'

const fail = (m) => { console.error(`LIVE-3952: ${m}`); process.exit(1) }
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : fail(`${p} is missing`))

const core = read('lib/crm/tasks-core.ts')
if (!/export type TaskStatus = 'open' \| 'doing' \| 'done' \| 'snoozed'/.test(core)) fail('a to-do cannot be Doing')
if (!/export const OPEN_TASK_STATUSES: readonly TaskStatus\[\] = \['open', 'doing'\]/.test(core)) fail('Doing is not counted as open')
// Every count of open to-dos reads the one list: Today's digest, workload, the Deals follow-ups.
for (const p of ['lib/work/today-digest.ts', 'lib/team/team.ts', 'lib/crm/pipeline.ts', 'lib/crm/creator-deal.ts', 'lib/calendar/hold-lapse.ts']) {
  // (crm_deals has an 'open' status of its own in two of these files, so the test is the list's presence.)
  if (!/\.in\('status', OPEN_TASK_STATUSES\)/.test(read(p))) fail(`${p} does not read the open statuses`)
}
for (const p of ['lib/work/workload-core.ts', 'lib/work/needs-you-core.ts', 'lib/work/rollup-core.ts']) {
  if (!/isOpenTask[(<]/.test(read(p))) fail(`${p} does not ask isOpenTask`)
}

const page = read('app/(main)/spaces/[slug]/settings/todos/page.tsx')
if (!/planTitle\.has\(t\.planId\)/.test(page)) fail('the screen would show to-dos of a project the caller cannot read')
const place = read('app/(main)/spaces/[slug]/settings/todos/todos-place.tsx')
if (!/screen="todos"/.test(place) || !/<ViewBar/.test(place)) fail('the screen has no view bar or saved views')
if (!/Will add/.test(place) || !/readQuickAdd[(<]/.test(place)) fail('quick add does not show what it understood')
const actions = read('app/(main)/spaces/[slug]/settings/todos/actions.ts')
if (!/readQuickAdd[(<]/.test(actions)) fail('the server trusts the browser reading of a quick add line')
if (!/addCollaboratorAssignee[(<]/.test(actions)) fail('a Collaborator handed a to-do is not put on its project')
const view = read('lib/work-views/todo-view.ts')
if (!/TODO_DEFAULT_GROUP: WorkGroup = 'week'/.test(view) || !/return OWNER_ME/.test(view)) fail('the screen does not open on Mine by due week')
if (!/data-next-todo/.test(read('app/(main)/spaces/[slug]/settings/plans/plans-place.tsx'))) fail('a project row does not show its next to-do')
console.log('LIVE-3952: the To-dos screen, Doing and quick add are in')
