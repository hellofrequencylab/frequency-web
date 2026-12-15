// LIVE-3906 probe: a to-do in the project panel opens from its title to a description, links to tap
// and its details; to-dos that share a "Group: " lead sit under one header; and only an event is told
// what it needs "before this can go live".
import { readFileSync, existsSync } from 'node:fs'

const fail = (m) => { console.error(`LIVE-3906: ${m}`); process.exit(1) }
const dir = 'app/(main)/spaces/[slug]/settings/calendar'
if (!existsSync('lib/calendar/todo-details.ts')) fail('the to-do details helper is missing')
const lib = readFileSync('lib/calendar/todo-details.ts', 'utf8')
for (const fn of ['todoDetails', 'splitTodoTitle', 'groupTodos']) {
  if (!new RegExp(`export function ${fn}[(<]`).test(lib)) fail(`${fn} is missing`)
}
if (!/protocol === 'http:' \|\| url\.protocol === 'https:'/.test(lib)) fail('a link is not held to web addresses')
const drawer = readFileSync(`${dir}/plan-drawer.tsx`, 'utf8')
if (!/data-plan-todo-open=\{t\.id\}/.test(drawer) || !/aria-expanded=\{isOpen\}/.test(drawer)) fail('the title does not open the to-do')
if (!/<PlanTodoDetails/.test(drawer)) fail('the open to-do does not show its description and links')
if (!/data-plan-todo-facts/.test(drawer)) fail('the open to-do does not show its details')
if (!/groupTodos\(todoOrder\.open, todos\)/.test(drawer)) fail('to-dos are not gathered under their headers')
if (!/goesLive \? 'Still needed before this can go live' : 'Still to do'/.test(drawer)) fail('a project that is not an event is still told it must go live')
if (!existsSync(`${dir}/plan-todo-details.tsx`)) fail('the details component is missing')
const details = readFileSync(`${dir}/plan-todo-details.tsx`, 'utf8')
if (!/data-plan-todo-links/.test(details) || !/describeSpaceTodo\(slug, taskId, draft\)/.test(details)) fail('links are not drawn, or the description cannot be edited')
const actions = readFileSync(`${dir}/task-actions.ts`, 'utf8')
if (!/export async function describeSpaceTodo/.test(actions) || !/setTaskNotesInScope\(taskId, notes \|\| null, editor\.spaceId\)/.test(actions)) fail('the description write is not scoped to the Space')
const plan = readFileSync(`${dir}/plan-actions.ts`, 'utf8')
if (!/plan\.targetKind === 'event' \? EVENT_MANIFEST\.fields : \[\]/.test(plan)) fail('a project that is not an event is still asked for an event\'s fields')
console.log('LIVE-3906: a to-do opens to its description, links and details')
