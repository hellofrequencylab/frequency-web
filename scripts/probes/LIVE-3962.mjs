// LIVE-3962 probe: a project has its own page with its to-do lists, and the side panel is settings only.
import { existsSync, readFileSync } from 'node:fs'

const fail = (m) => { console.error(`LIVE-3962: ${m}`); process.exit(1) }
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : fail(`${p} is missing`))

const page = read('app/(main)/spaces/[slug]/settings/plans/[planId]/page.tsx')
// Read on the caller's own session, so a Private project the caller is not on gives up nothing.
if (!/await getSpacePlan[(<]space\.id, planId\)/.test(page) || !/if \(!plan \|\| plan\.archivedAt\) notFound\(\)/.test(page)) fail('the page does not read the project on the session')
if (!/Promise\.all\(\[listPlanTodos[(<]/.test(page)) fail('the page does not read its to-dos on the server in one pass')
const client = read('app/(main)/spaces/[slug]/settings/plans/[planId]/project-page.tsx')
if (!/groupTodos[(<]/.test(client) || !/data-project-list=/.test(client)) fail('the page does not draw the to-dos as lists')
if (!/quickAddTodo[(<]/.test(client) || !/setTodoStatus[(<]/.test(client)) fail('a to-do cannot be added or moved on the page')
if (!/<PlanDrawer[\s\S]{0,200}settingsOnly/.test(client)) fail('the side panel opens with more than settings')
const drawer = read('app/(main)/spaces/[slug]/settings/calendar/plan-drawer.tsx')
if (!/\{settingsOnly \? null : \(\s*\n\s*<div className="space-y-2 plan-todos" data-plan-todos>/.test(drawer)) fail('the settings panel still carries the to-dos')
const place = read('app/(main)/spaces/[slug]/settings/plans/plans-place.tsx')
if (!/router\.push\(projectPageHref[(<]slug, id\)\)/.test(place)) fail('clicking a project does not open its page')
console.log('LIVE-3962: a project has its own page, and the panel is settings only')
