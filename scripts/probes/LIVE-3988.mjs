// LIVE-3988 probe: labels can be edited on a project and a to-do, and a to-do opens over its project.
import { existsSync, readFileSync } from 'node:fs'

const fail = (m) => { console.error(`LIVE-3988: ${m}`); process.exit(1) }
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : fail(`${p} is missing`))
const dir = 'app/(main)/spaces/[slug]/settings'

const clean = read('lib/work-views/labels.ts')
if (!/export function cleanLabels[(<]/.test(clean)) fail('nothing decides what a label may be')
const field = read('components/work-views/labels-field.tsx')
if (!/setShown\(was\)/.test(field) || !/setError\(res\.error\)/.test(field)) fail('a refused label write does not put the row back')
const project = read(`${dir}/calendar/project-deal-actions.ts`)
if (!/export async function setProjectLabels[(<]/.test(project) || !/updateSpacePlan[(<]editor\.space\.id, planId, \{ labels \}\)/.test(project)) fail('a project label is not written on the session')
const todos = read(`${dir}/todos/actions.ts`)
if (!/export async function setTodoLabels[(<]/.test(todos)) fail('a to-do has no label action')
if (!/if \(task\.planId && !\(await getSpacePlan[(<]editor\.spaceId, task\.planId\)\)\) return fail/.test(todos)) fail('a to-do on a project the caller cannot read can still be labelled')
const page = read(`${dir}/plans/[planId]/project-page.tsx`)
if (!/setProjectLabels[(<]slug, plan\.id, next\)/.test(page) || !/setTodoLabels[(<]slug, t\.id, next\)/.test(page)) fail('the project page cannot edit labels')
if (!/useState<string \| null>\(openTodoId\)/.test(page)) fail('a link cannot open a to-do over its project')
const place = read(`${dir}/todos/todos-place.tsx`)
if (!/\?todo=\$\{t\.id\}&from=todos/.test(place) || !/setTodoLabels[(<]slug, t\.id, next\)/.test(place)) fail('To-dos does not open a to-do over its project, or cannot edit its labels')
console.log('LIVE-3988: labels are editable, and a to-do opens over its project')
