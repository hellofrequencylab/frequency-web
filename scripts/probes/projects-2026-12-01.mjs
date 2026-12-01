#!/usr/bin/env node
// Simple Projects (owner 2026-12-01: "Call the tabs projects and create a simple project management page
// where you can click on one and it opens in the side bar"; card "Projects and Deals together now";
// ADR-2001). One probe per row: `node scripts/probes/projects-2026-12-01.mjs <ID>`. Each reads the code an
// owner runs through and exits 1 (FAIL) while the gap its row names still stands.
import { existsSync, readFileSync } from 'node:fs'

const root = new URL('../../', import.meta.url)
const has = (p) => existsSync(new URL(p, root))
const code = (p) =>
  (has(p) ? readFileSync(new URL(p, root), 'utf8') : '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')

const SETTINGS = 'app/(main)/spaces/[slug]/settings'

const PROBES = {
  // The console calls the place Projects: the Space and Admin menus, the page, its button and the drawer.
  'SCAN-1409': () => {
    const f = []
    if (!/key: 'plans', label: 'Projects'/.test(code('components/frequency/admin/space-console.tsx'))) f.push('the Space console menu still says Plans')
    if (!/key: 'plans', label: 'Projects'/.test(code('components/frequency/admin/admin-console.tsx'))) f.push('the Admin console menu still says Plans')
    if (!/id: 'plans', href: '\/admin\/plans', label: 'Projects'/.test(code('lib/nav/studio.ts'))) f.push('the Admin rail row still says Plans')
    const page = code(`${SETTINGS}/plans/page.tsx`)
    if (!/title="Projects"/.test(page)) f.push('the page is still titled Plans')
    if (!/Start a project/.test(page)) f.push('the page has no "Start a project" button')
    const drawer = code(`${SETTINGS}/calendar/plan-drawer.tsx`)
    if (/'Save Plan'|Archive Plan|Share this Plan/.test(drawer)) f.push('the drawer still says Save Plan, Archive Plan or Share this Plan')
    return f
  },
  // Deals are projects too: the Projects page shows a Space's deals and opens one in the side drawer.
  'SCAN-1410': () => {
    const f = []
    const page = code(`${SETTINGS}/plans/page.tsx`)
    if (!/getDeals\(space\.id\)/.test(page) || !/deals=\{deals\}/.test(page)) f.push('the Projects page does not read or hand on the Space deals')
    const place = code(`${SETTINGS}/plans/plans-place.tsx`)
    if (!/DEALS_CHIP/.test(place) || !/<DealDrawer/.test(place)) f.push('the Projects page has no Deals chip or no deal drawer')
    const drawer = code(`${SETTINGS}/plans/deal-drawer.tsx`)
    if (!/align="drawer"/.test(drawer)) f.push('a deal does not open in a side drawer')
    if (!/toggleSpaceDealTask\(/.test(drawer) || !/moveSpaceDeal\(/.test(drawer)) f.push('the deal drawer cannot tick a to-do or move the stage')
    return f
  },
  // Collaborators: a project lists the people working it, and the team that runs it adds or removes them.
  'SCAN-1411': () => {
    const f = []
    if (!has('supabase/migrations/20270346710000_space_plan_members.sql')) f.push('there is no space_plan_members migration')
    if (!/space_plan_members:/.test(code('lib/database.types.ts'))) f.push('lib/database.types.ts has no space_plan_members')
    if (!/<PlanCollaborators/.test(code(`${SETTINGS}/calendar/plan-drawer.tsx`))) f.push('the project drawer shows no collaborators')
    const actions = code(`${SETTINGS}/calendar/collaborator-actions.ts`)
    if (!/assigneeChoicesForPlan\(/.test(actions) || !/export async function setPlanCollaborator/.test(actions)) f.push('there is no gated write to add or remove a collaborator')
    return f
  },
}

const id = process.argv[2]
if (!id || !PROBES[id]) {
  console.error(`usage: node scripts/probes/projects-2026-12-01.mjs <${Object.keys(PROBES).join('|')}>`)
  process.exit(2)
}
const f = PROBES[id]()
if (f.length) {
  console.error(`${id} FAIL\n - ${f.join('\n - ')}`)
  process.exit(1)
}
console.log(`${id} ok`)
