// LIVE-3960 probe: the view bar has its new groups and sorts, and Show picks the List's columns.
import { existsSync, readFileSync } from 'node:fs'

const fail = (m) => { console.error(`LIVE-3960: ${m}`); process.exit(1) }
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : fail(`${p} is missing`))

const view = read('lib/work-views/view.ts')
if (!/PROJECT_WORK_GROUPS = \[[^\]]*'week'[^\]]*'label'/.test(view)) fail('Projects cannot group by due week or label')
if (!/PROJECT_WORK_SORTS = \[[^\]]*'changed'/.test(view)) fail('Projects cannot sort by last changed')
if (!/export function parseHiddenColumns[(<]/.test(view) || !/export function hiddenColumnsWord[(<]/.test(view)) fail('the hidden columns have no address word')
const todo = read('lib/work-views/todo-view.ts')
if (!/TODO_GROUPS = \[[^\]]*'priority'[^\]]*'label'/.test(todo)) fail('To-dos cannot group by priority or label')
if (!/TODO_SORTS = \[[^\]]*'priority'[^\]]*'changed'/.test(todo)) fail('To-dos cannot sort by priority or last changed')
// A saved view keeps the columns, and still drops every word that is not a key.
if (!/const VIEW_KEYS = \[[^\]]*'hide'[^\]]*\] as const/.test(read('lib/work-views/saved-views.ts'))) fail('a saved view drops its columns')
const bar = read('components/work-views/view-bar.tsx')
if (!/data-view-show/.test(bar) || !/onHiddenChange/.test(bar)) fail('the view bar has no Show button')
const plans = read('app/(main)/spaces/[slug]/settings/plans/plans-place.tsx')
if (!/columns=\{view === 'list' \? LIST_COLUMN_OPTIONS : undefined\}/.test(plans)) fail('Show is not offered on the Projects List only')
if (!/--plan-cols/.test(plans) || !/data-col-name/.test(plans)) fail('the Projects List does not draw the chosen columns')
if (/md:grid-cols-\[minmax\(0,2\.4fr\)/.test(plans)) fail('a Projects List row still draws fixed columns')
const place = read('lib/calendar/plans-place.ts')
if (!/q\.set\('hide', hide\)/.test(place)) fail('the Projects address does not carry the hidden columns')
if (!/hidden=\{hidden\}/.test(read('app/(main)/spaces/[slug]/settings/todos/todos-place.tsx'))) fail('To-dos has no Show button')
if (!/due_on, status, labels,/.test(read('lib/calendar/plans.ts'))) fail("a project's labels are not read")
console.log('LIVE-3960: the new groups, sorts and the Show button are in')
