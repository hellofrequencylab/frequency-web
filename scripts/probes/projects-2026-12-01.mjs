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
  // One board for everything (owner 2026-12-01): deals sit on the one project board in the column their own
  // stage matches, and there is no second Deals board.
  'SCAN-1421': () => {
    const f = []
    const place = code(`${SETTINGS}/plans/plans-place.tsx`)
    if (/Deals by stage|clientColumns|splitClientCards|boardFor\(/.test(place)) f.push('the Projects page still draws a second Deals board')
    if (!/label=(?:"Projects by (?:stage|status)"|\{`Projects by [^`]*`\})[^>]*lead=\{looseColumn\}/.test(place)) f.push('deals with no project do not lead the one board')
    if (/buildClientBoard/.test(code(`${SETTINGS}/plans/page.tsx`))) f.push('the page still builds a client board')
    if (!/CLIENT_BOARD_STAGE\[/.test(code('lib/calendar/planner/adapters.ts'))) f.push('a deal does not take the column its own stage matches')
    return f
  },
  // The board's columns are the project's status, Active, Deferred and Done, and a card's menu sets it
  // (owner 2026-12-01 23:01Z).
  'LIVE-2653': () => {
    const f = []
    const place = code(`${SETTINGS}/plans/plans-place.tsx`)
    if (!/statusBoard\(buildBoard\(/.test(code(`${SETTINGS}/plans/page.tsx`))) f.push('the board still groups projects by stage')
    if (!/key: 'active', label: 'Active'[\s\S]*key: 'deferred', label: 'Deferred'[\s\S]*key: 'done', label: 'Done'/.test(code('lib/calendar/project-status-board.ts'))) f.push('the columns are not Active, Deferred and Done')
    if (!/setProjectStatus\(quick\.slug, card\.id/.test(place)) f.push('a card cannot set its status in place')
    if (/moveProjectStage\(/.test(place)) f.push('the card still moves by stage')
    if (!/export async function setProjectStatus/.test(code(`${SETTINGS}/calendar/project-deal-actions.ts`))) f.push('there is no status action')
    return f
  },
  // Delete forever is narrower than editing (review 2026-12-02): only the project owner, its starter or a
  // Space admin may delete, and a Client Plan in a non-root Space links to that Space's own deal page, not
  // the staff-only Console Pipeline.
  'LIVE-2666': () => {
    const f = []
    const actions = code(`${SETTINGS}/calendar/plan-actions.ts`)
    const del = actions.slice(actions.indexOf('export async function deleteSpacePlan'))
    if (!/mayDeleteProject\(/.test(del.slice(0, 900))) f.push('any Editor can still delete a teammate project for good')
    if (!/isSpaceAdmin\) return true[\s\S]*ownerProfileId === viewerId \|\| plan\.createdBy === viewerId/.test(code('lib/calendar/project-delete-guard.ts'))) f.push('the delete rule is not owner, starter or Space admin')
    const link = code('lib/crm/client-plan.ts')
    if (/\/admin\/crm\/pipeline\/\$\{dealId\}/.test(link) || !/dealHref\(dealId, space, rootSpaceId\)/.test(link)) f.push('a Client Plan still links to the staff-only Console Pipeline')
    return f
  },
  // Delete forever, Deferred instead of Cancelled, and a put-away deal never comes back as a new project
  // (owner 2026-12-01 22:55Z: "just delete a mutafucka and make it go away forever... Call it Deferred").
  'LIVE-2665': () => {
    const f = []
    const place = code(`${SETTINGS}/plans/plans-place.tsx`)
    const drawer = code(`${SETTINGS}/calendar/plan-drawer.tsx`)
    if (!/export async function deleteSpacePlan/.test(code(`${SETTINGS}/calendar/plan-actions.ts`))) f.push('there is no delete action for a project')
    if (!/from\('space_plans'\)\.delete\(\)/.test(code('lib/calendar/plans-store.ts'))) f.push('nothing deletes the project row')
    if (!/deleteSpacePlan\(quick\.slug/.test(place)) f.push('the card quick panel has no Delete')
    if (!/Delete forever/.test(drawer)) f.push('the drawer has no Delete forever')
    if (!/deleteSpaceDeal\(slug, deal\.id\)/.test(code(`${SETTINGS}/plans/deal-drawer.tsx`))) f.push('a deal with no project cannot be deleted from the board')
    if (/label: 'Cancelled'/.test(code('lib/calendar/planner/board.ts')) || /label: 'Cancelled'/.test(place)) f.push('the board still says Cancelled')
    if (!/dealIdsByPlan\(space\.id, \{ includeArchived: true \}\)/.test(code(`${SETTINGS}/plans/page.tsx`))) f.push('an archived deal project lets its deal come back as a loose card')
    return f
  },
  // Close and Archive really close the drawer, and a card tap shows its quick panel with Edit (owner 2026-12-01).
  'SCAN-1428': () => {
    const f = []
    const place = code(`${SETTINGS}/plans/plans-place.tsx`)
    if (/replaceState\(window\.history\.state/.test(place)) f.push('the page hands Next its own history state back, so Close leaves the drawer open')
    if (/onArchived=\{\(\) => \{\s*closeOpen\(\)/.test(place)) f.push('Archive closes the drawer twice')
    if (!/data-plan-card-quick/.test(place) || !/>\s*Edit\s*</.test(place)) f.push('a card tap does not show the quick panel with Edit')
    if (!/export async function moveProjectStage/.test(code(`${SETTINGS}/calendar/plan-actions.ts`))) f.push('there is no Move to action for a card')
    if (!/key: 'plans', label: 'Projects', href: [^,]+, icon: 'projects'/.test(code('components/frequency/admin/space-console.tsx'))) f.push('the Projects menu item still uses the old icon')
    return f
  },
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
    // Deals became a kind of project (owner 2026-12-01, SCAN-1413): the Deals kind chip, not a chip of its own.
    if (!/label: 'Deals', targets: \['client'\]/.test(code('lib/calendar/plans-place.ts')) || !/<DealDrawer/.test(place)) f.push('the Projects page has no Deals kind or no deal drawer')
    const drawer = code(`${SETTINGS}/plans/deal-drawer.tsx`)
    if (!/align="drawer"/.test(drawer)) f.push('a deal does not open in a side drawer')
    if (!/toggleSpaceDealTask\(/.test(drawer) || !/moveSpaceDeal\(/.test(drawer)) f.push('the deal drawer cannot tick a to-do or move the stage')
    return f
  },
  // Deals are a kind of project (owner 2026-12-01: "roll everything into Projects. Deals are just a thing you
  // can do with Projects"): no Deals tab in either console, no separate Deals board, a deal shows once on its
  // project, the drawer carries the deal and picks the owner.
  'SCAN-1413': () => {
    const f = []
    if (/key: 'deals'/.test(code('components/frequency/admin/space-console.tsx'))) f.push('the Space console still has a Deals tab')
    if (/key: 'deals'/.test(code('components/frequency/admin/admin-console.tsx'))) f.push('the Admin console still has a Deals tab')
    const place = code(`${SETTINGS}/plans/plans-place.tsx`)
    if (/DealsBoard|DEALS_CHIP/.test(place)) f.push('the Projects page still draws a separate Deals board or chip')
    if (!/dealByPlan/.test(place) || !/openSpaceClientPlan\(/.test(place)) f.push('a deal is not shown once on its project, or opening one does not start its project')
    if (!/dealIdsByPlan\(space\.id[,)]/.test(code(`${SETTINGS}/plans/page.tsx`))) f.push('the Projects page does not read which project carries which deal')
    const drawer = code(`${SETTINGS}/calendar/plan-drawer.tsx`)
    if (!/<ProjectDealSection/.test(drawer)) f.push('the project drawer has no Deal section')
    if (!/<PlanOwnerField/.test(drawer)) f.push('the project drawer cannot change the owner')
    const actions = code(`${SETTINGS}/calendar/project-deal-actions.ts`)
    if (!/export async function makeProjectADeal/.test(actions) || !/export async function setProjectOwner/.test(actions)) f.push('there is no gated write to make a project a deal or set its owner')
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
