#!/usr/bin/env node
// The lead pipeline and calendar audit of 2026-11-28 (project thread "Weave the lead pipeline into the
// calendar"). Question: can Daniel and Feargal run Frequency's lead pipeline through the Frequency
// team calendar? One probe per row: `node scripts/probes/pipeline-calendar-2026-11-28.mjs <ID>`.
// Each checks the consequence its row names in the code a teammate actually runs through.
// Exit 1 (FAIL) while the gap stands.
import { existsSync, readFileSync } from 'node:fs'

const root = new URL('../../', import.meta.url)
const has = (p) => existsSync(new URL(p, root))
const code = (p) =>
  (has(p) ? readFileSync(new URL(p, root), 'utf8') : '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')

const CRM_ACTIONS = 'app/(main)/admin/crm/actions.ts'
const DEAL_DETAIL = 'app/(main)/admin/crm/pipeline/[id]/deal-detail.tsx'
const PIPELINE_PAGE = 'app/(main)/admin/crm/pipeline/page.tsx'
const DEAL_PAGE = 'app/(main)/admin/crm/pipeline/[id]/page.tsx'
const WORK_PAGE = 'app/(main)/admin/work/page.tsx'
const TASKS = 'lib/crm/tasks.ts'
const DUE = 'lib/calendar/due-dates.ts'

// A gate that admits only the Executive Admin: requireAdmin('janitor') with no staff option, or the
// actions' authorizeAction(caller, 'janitor').
const janitorOnly = (src) =>
  /requireAdmin\(\s*'janitor'\s*\)/.test(src) || /authorizeAction\([^)]*'janitor'\s*\)/.test(src)

const PROBES = {
  // A follow-up added on a deal can be handed to a teammate, so it reaches their Inbox To-dos.
  'SCAN-1379': () => {
    const f = []
    if (!/assignee_profile_id/.test(code(CRM_ACTIONS))) f.push('a deal follow-up is saved with nobody holding it')
    if (!/assignee/i.test(code(DEAL_DETAIL))) f.push('the deal page has no way to pick who does the follow-up')
    return f
  },
  // A deal follow-up on the team calendar and in Work says which deal it is and opens it.
  'SCAN-1380': () => {
    const f = []
    if (!/deal_id/.test(code(TASKS))) f.push('the to-do read behind the calendar and Work drops which deal a follow-up belongs to')
    if (!/deal/i.test(code(DUE))) f.push('a deal follow-up paints as a bare "To-do" chip with no deal name and no way to open the deal')
    return f
  },
  // A Site Admin on the Frequency team (Feargal) can open the pipeline, a deal, and the Work page.
  'SCAN-1381': () =>
    [
      [PIPELINE_PAGE, 'the Pipeline board'],
      [DEAL_PAGE, 'a deal page'],
      [CRM_ACTIONS, 'every pipeline write (add, move, log, follow-up)'],
      [WORK_PAGE, 'the Work page'],
    ]
      .filter(([p]) => janitorOnly(code(p)))
      .map(([, what]) => `${what} admits the Executive Admin only, so a Site Admin is sent away`),
  // A lead that lands in a Space with no owner (the Frequency Space today) still tells its team.
  'SCAN-1382': () => {
    const n = code('lib/crm/lead-notify.ts')
    return /if \(!owner\) return \{ belled: false, emailed: false \}/.test(n) && !/space_members|listSpaceMembers|teamAdmins/.test(n)
      ? ['a new lead in a Space with no owner bells nobody (the Frequency Space has no owner)']
      : []
  },
  // An overdue deal follow-up nudges someone: its holder, else the deal's owner.
  'SCAN-1383': () =>
    /crm_deals|deal_id|dealOwner/.test(code('lib/calendar/hold-lapse.ts') + code('lib/calendar/hold-lapse-core.ts'))
      ? []
      : ['the overdue sweep only falls back to a Plan owner, and a deal follow-up has no Plan, so nobody is nudged'],
  // A deal's logged meeting and its expected close date show on the team calendar.
  'SCAN-1384': () => {
    const f = []
    const cal = ['lib/calendar/admin-calendar.ts', 'lib/calendar/due-dates-store.ts', 'lib/calendar/registry.ts'].map(code).join('\n')
    if (!/expected_close|expectedClose/.test(cal)) f.push("a deal's expected close date never reaches the calendar")
    const add = code(CRM_ACTIONS)
    if (!/space_calendar_entries|createCalendarEntry|createEntry/.test(add)) f.push('logging a meeting on a deal writes a note only, nothing on the calendar')
    return f
  },
  // A deal's owner can change, and a new lead gets one.
  'SCAN-1385': () => {
    const f = []
    const upd = code(CRM_ACTIONS).split('export async function updateDeal')[1]?.split('export async function')[0] ?? ''
    if (!/owner/i.test(upd)) f.push("updateDeal cannot change a deal's owner")
    if (!/owner_id/.test(code('lib/crm/lead-deal.ts'))) f.push('a contact-form lead lands with no owner')
    return f
  },
  // The deal card shows the person's timeline; broadcasts write to it.
  'SCAN-1386': () => {
    const f = []
    if (!/timeline|Interactions/i.test(code(DEAL_PAGE))) f.push("the deal page never reads the person's conversation timeline")
    if (!/recordContactInteraction/.test(code('lib/email-studio/broadcast.ts'))) f.push('a campaign send never lands on the person\'s timeline')
    return f
  },
  // Paying moves the deal to Won.
  'SCAN-1387': () =>
    /markDealWon|dealWonOnPayment/.test(code('lib/crm/deal-won.ts')) ? [] : ['nothing moves a deal to Won when its person pays'],
  // A client Plan, opened from the deal.
  'SCAN-1388': () => {
    const f = []
    if (!/'client'/.test(code('lib/calendar/plans.ts'))) f.push('a Plan cannot be about a client')
    if (!/[Cc]lient Plan/.test(code(DEAL_DETAIL))) f.push('the deal page has no client Plan')
    return f
  },
  // Frameworks: to-dos with roles and offsets, opened on Won.
  'SCAN-1389': () => {
    const f = []
    if (!/role/i.test(code('lib/calendar/playbooks.ts'))) f.push('a playbook to-do has no role, so every copied to-do starts unassigned')
    if (!/playbook|framework/i.test(code('lib/crm/deal-won.ts'))) f.push('winning a deal starts no framework')
    return f
  },
  // Drag between stages, and a working board on every Space.
  'SCAN-1390': () => {
    const f = []
    if (!/draggable|onDrop|useDrag|dnd/.test(code('app/(main)/admin/crm/pipeline-board.tsx'))) f.push('the Console board has no drag and drop')
    if (!/moveSpaceDeal|moveDeal/.test(code('modules/crm/components/space-pipeline.tsx'))) f.push("a Space's own pipeline cannot move a deal")
    return f
  },
  // Vera can hold a lead and draft for approval.
  'SCAN-1391': () =>
    /vera_holds|veraHolds/.test(code('lib/ai/vera/today.ts') + code('lib/crm/pipeline.ts')) ? [] : ['Vera cannot hold a lead'],
}

const id = process.argv[2]
const probe = PROBES[id]
if (!probe) {
  console.error(`unknown row ${id}; known: ${Object.keys(PROBES).join(', ')}`)
  process.exit(2)
}
const fails = probe()
if (fails.length) {
  for (const m of fails) console.log(`FAIL ${id}: ${m}`)
  process.exit(1)
}
console.log(`PASS ${id}`)
