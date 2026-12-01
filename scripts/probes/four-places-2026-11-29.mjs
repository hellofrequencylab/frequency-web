#!/usr/bin/env node
// The "four places" clarity plan for project management (project thread "Simplify the project management
// design", 2026-11-29; strategy page https://claude.ai/artifact/D3MGmSK9gNyZWDFTUUYztY; ADR-1994).
// Owner rulings 2026-11-29 (decision cards): "Four places"; "Today page; Inbox is news only"; "Keep Admin
// and Public views on the tab".
//
// Two things (a Plan and a To-do, plus a Deal where CRM is on) live in four places: Today, Calendar, Plans,
// Deals. One probe per row: `node scripts/probes/four-places-2026-11-29.mjs <ID>`. Each reads the code a
// Space owner actually runs through and exits 1 (FAIL) while the gap its row names still stands.
import { existsSync, readFileSync } from 'node:fs'

const root = new URL('../../', import.meta.url)
const has = (p) => existsSync(new URL(p, root))
const code = (p) =>
  (has(p) ? readFileSync(new URL(p, root), 'utf8') : '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')

const CAL = 'app/(main)/spaces/[slug]/settings/calendar'
const SPACE_SETTINGS = 'app/(main)/spaces/[slug]/settings'
const TODAY_PAGE = `${SPACE_SETTINGS}/today/page.tsx`
const PLANS_PAGE = `${SPACE_SETTINGS}/plans/page.tsx`
const NEEDS = 'lib/work/needs-you.ts'

const PROBES = {
  // STEP 1. One name per thing: a Plan's or a deal's step is a To-do, never a Task or a Follow-up.
  'SCAN-1393': () => {
    const f = []
    if (/title="Tasks"/.test(code('modules/crm/components/space-tasks-panel.tsx'))) f.push('Space CRM lists to-dos under "Tasks"')
    if (/label="Tasks due"/.test(code('app/(main)/spaces/[slug]/crm/page.tsx'))) f.push('Space CRM counts "Tasks due"')
    if (/label: 'Task'/.test(code('app/(main)/admin/crm/pipeline/[id]/deal-detail.tsx'))) f.push('the deal page calls a to-do a "Task"')
    if (/'Follow-up'/.test(code('lib/calendar/due-dates.ts'))) f.push('calendar chips call a deal to-do a "Follow-up"')
    if (/Pipeline follow-up/.test(code('app/(main)/admin/work/page.tsx'))) f.push('Work calls a deal to-do a "Pipeline follow-up"')
    return f
  },
  // STEP 1. A pipeline item is a Deal everywhere: never a card, a Who, a prospect or a lead in what people read.
  'SCAN-1394': () => {
    const f = []
    const board = code('app/(main)/admin/crm/pipeline-board.tsx')
    const deal = code('app/(main)/admin/crm/pipeline/[id]/deal-detail.tsx')
    if (/A card needs a title|card\{shown\.length/.test(board)) f.push('the Pipeline board calls a deal a "card"')
    if (/Delete card|holds this lead/.test(deal)) f.push('the deal page says "card" or "lead"')
    if (/every prospect by stage/.test(code('lib/nav/studio.ts'))) f.push('the admin menu describes deals as "prospects"')
    return f
  },
  // STEP 1. Plan starters are Templates: the Plans desk and the client Plan card never say Playbook or framework.
  'SCAN-1395': () => {
    const f = []
    const panel = code(`${CAL}/calendar-plans-panel.tsx`)
    if (/title="Playbooks"|Playbook title/.test(panel)) f.push('the Plans panel calls a Plan starter a "Playbook"')
    if (/>[^<{]*\bframework\b|`[^`]*\bframework\b[^`]*`|'[^']*\bframework\b[^']*'/.test(code('components/crm/client-plan-panel.tsx')))
      f.push('the client Plan card calls a template a "framework"')
    return f
  },
  // STEP 1. "Needs you" copy follows NAMING: a Pencil ends, nothing is a "hold" or "pencilled".
  'SCAN-1396': () => {
    const n = code('lib/calendar/planner/needs-you.ts')
    const f = []
    if (/The hold on|Hold ended|Hold ends/.test(n)) f.push('needs-you copy says "hold"')
    if (/pencilled/.test(n)) f.push('needs-you copy says "pencilled" (NAMING: penciled, one l, and prefer "Pencil")')
    return f
  },
  // STEP 1. The team calendar page holds a calendar: no desk of tabs under it, no Plans view tab inside it,
  // no Plans list or "Team this week" in its rail, and the needs-you strip is one summary line.
  'SCAN-1397': () => {
    const f = []
    if (/'plans'/.test((code('lib/calendar/planner/suite-model.ts').match(/SUITE_VIEWS = \[[^\]]*\]/) || [''])[0]))
      f.push('Calendar still carries a "Plans" view tab beside Month, Week and Agenda')
    if (/<CalendarDeskPanels\b/.test(code(`${CAL}/page.tsx`))) f.push('a four-tab desk (To-dos, Plans, Shared, Manage events) still sits under the calendar')
    const rail = code('components/calendar-suite/suite-rail.tsx')
    if (/Team this week/.test(rail)) f.push('the rail still shows "Team this week"')
    if (/cal-rail-h">Plans</.test(rail)) f.push('the rail still lists every Plan')
    if (/cal-need\b|className="cal-need"/.test(code('components/calendar-suite/suite-needs-you.tsx')))
      f.push('needs-you is still a strip of one chip per item instead of one summary line that links to Today')
    return f
  },
  // STEP 1. The Calendar tab's switch reads Team view / Public view, the same words as the console, and the
  // "Nothing is scheduled" line only shows on the public view.
  'SCAN-1398': () => {
    const f = []
    const views = code('components/calendar-suite/space-calendar-views.tsx') + code('lib/calendar/audience.ts')
    if (/'Admin view'/.test(views)) f.push('the Calendar tab says "Admin view" where the console says "Team view"')
    return f
  },
  // STEP 2. One "needs you" model: decisions waiting on you, then to-dos by when they are due, then the ones
  // nobody has. Today in the Space console, the Console and the calendar summary all read it.
  'SCAN-1399': () => {
    const f = []
    if (!/export (async )?function (loadNeedsYou|needsYou)\b/.test(code(NEEDS))) f.push(`there is no shared needs-you model (${NEEDS})`)
    if (!has(TODAY_PAGE)) f.push('a Space console has no Today page')
    else if (!/lib\/work\/needs-you/.test(code(TODAY_PAGE))) f.push('the Space Today page does not read the shared needs-you model')
    return f
  },
  // STEP 2. The Console's Work page becomes Today across every Space you run (same component, a Space column).
  'SCAN-1400': () => {
    const f = []
    if (!has('app/(main)/admin/today/page.tsx')) f.push('the Console has no Today page')
    else if (!/lib\/work\/needs-you/.test(code('app/(main)/admin/today/page.tsx'))) f.push('Console Today does not read the shared needs-you model')
    if (/<SectionHeader[^>]*Nobody has these yet|Live Plans/.test(code('app/(main)/admin/work/page.tsx'))) f.push('/admin/work is still its own rollup instead of sending to Today')
    return f
  },
  // STEP 2. The Inbox is news only: its To-dos tab is gone and old links land on Today.
  'SCAN-1401': () => {
    const f = []
    if (/todos: 'To-dos'/.test(code('app/(main)/inbox/page.tsx'))) f.push('the Inbox still has a To-dos tab')
    return f
  },
  // STEP 2. Space CRM has no Tasks tab of its own: a deal's to-dos show on Today and on the deal.
  'SCAN-1402': () => {
    const f = []
    if (/<SpaceTasks\b/.test(code('app/(main)/spaces/[slug]/crm/crm-body.tsx'))) f.push('Space CRM still renders its own to-do list (the Tasks section)')
    return f
  },
  // STEP 3. Plans is a place of its own: Board and List of every Plan, plus Templates, with Start a plan.
  'SCAN-1403': () => {
    const f = []
    if (!has(PLANS_PAGE)) f.push('a Space console has no Plans page')
    else {
      const p = code(PLANS_PAGE)
      if (!/Templates/.test(p)) f.push('the Plans page has no Templates view')
      if (!/Start a project/.test(p)) f.push('the Projects page has no "Start a project" button')
    }
    return f
  },
  // STEP 3. One Plan UI: a ?plan= link opens the Plan drawer only, never the Details-pane summary as well.
  'SCAN-1404': () => {
    const f = []
    if (has('components/calendar-suite/suite-plan-summary.tsx') && /SuitePlanSummary/.test(code('components/calendar-suite/suite-details.tsx')))
      f.push('the Details pane still draws its own Plan summary beside the Plan drawer')
    return f
  },
  // STEP 3. A client Plan moves through client stages (Setup, Launch, Running, Done), never event steps such
  // as "Make it a Production" or "ready to go live".
  'SCAN-1405': () => {
    const f = []
    if (!/CLIENT_STAGES|clientStages/.test(code('lib/calendar/plans.ts'))) f.push('client Plans have no stages of their own')
    if (/stage: 'plan'/.test(code('lib/crm/client-plan.ts'))) f.push('a client Plan starts on the event stage "plan" (Planning)')
    return f
  },
  // STEP 4. One Deals board: the Space and the Console draw the same board component.
  'SCAN-1406': () => {
    const f = []
    if (has('modules/crm/components/space-pipeline-board.tsx') && has('app/(main)/admin/crm/pipeline-board.tsx'))
      f.push('the Space and the Console still draw two separately built pipeline boards')
    return f
  },
  // STEP 4. A Space deal has its own page (to-dos, timeline, Start client Plan) instead of sending you back to the board.
  'SCAN-1407': () => {
    const f = []
    const href = code('lib/crm/deal-href.ts')
    if (!/\/crm\/deals\//.test(href)) f.push('a Space deal links back to the board instead of to a deal page')
    if (!has('app/(main)/spaces/[slug]/crm/deals/[id]/page.tsx')) f.push('there is no Space deal page')
    return f
  },
}

const id = process.argv[2]
if (!id || !PROBES[id]) {
  console.error(`usage: node scripts/probes/four-places-2026-11-29.mjs <${Object.keys(PROBES).join('|')}>`)
  process.exit(2)
}
const f = PROBES[id]()
if (f.length) {
  console.error(`${id} FAIL\n - ${f.join('\n - ')}`)
  process.exit(1)
}
console.log(`${id} ok`)
