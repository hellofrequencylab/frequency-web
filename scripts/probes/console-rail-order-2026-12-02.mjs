#!/usr/bin/env node
// Console rail and Projects chips (owner 2026-12-02: "Move Overview under today and before calendar" and
// "I want projects to have category sorting (All | To Do | Events | Deals)"). Exits 1 while the gap stands.
// Usage: node scripts/probes/console-rail-order-2026-12-02.mjs SCAN-1552|SCAN-1553
import { existsSync, readFileSync } from 'node:fs'

const root = new URL('../../', import.meta.url)
const code = (p) =>
  (existsSync(new URL(p, root)) ? readFileSync(new URL(p, root), 'utf8') : '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')

const PROBES = {
  'SCAN-1552': () => {
    const f = []
    const consoleCode = code('components/frequency/admin/admin-console.tsx')
    if (!/return \[first, overview, \.\.\.after, \.\.\.rest\]/.test(consoleCode)) f.push('the admin rail does not put Overview right under Today, above Calendar')
    if (!/const items = adminRail\(places, adminNavItems\(/.test(consoleCode)) f.push('the admin console does not draw its rail through adminRail')
    const test = code('components/frequency/admin/nav-model.test.ts')
    // Owner 2026-12-14 (LIVE-3733): Team is its own row between Projects and Community.
    if (!test.includes("['Today', 'Overview', 'Calendar', 'Projects', 'Team', 'Community']")) f.push('no test pins Today, Overview, Calendar, Projects')
    const model = code('lib/calendar/plans-place.ts')
    const labels = [...model.matchAll(/\{ key: '[a-z]+', label: '([^']+)', targets:/g)].map((m) => m[1])
    // Owner 2026-12-15 card "Deals in their own saved view" (LIVE-3916): the first chip reads Projects, not All.
    if (labels.join(', ') !== 'Projects, To Do, Events, Deals') f.push(`the Projects chips read ${labels.join(', ')}, not Projects, To Do, Events, Deals`)
    if (!/RETIRED_CHIPS = \['other'/.test(model)) f.push("an older ?kind=other link no longer lands on To Do")
    return f
  },
  // Each project carries a category (To Do, Events, Deals) a person sets in its drawer, and the List shows
  // each category as its own group (owner 2026-12-02: "I need to be able to categorize each project").
  'SCAN-1553': () => {
    const f = []
    const model = code('lib/calendar/plans-place.ts')
    if (!/export function categoryTarget\(/.test(model) || !/export function projectCategory\(/.test(model)) f.push('there is no category model over the stored type')
    const actions = code('app/(main)/spaces/[slug]/settings/calendar/project-deal-actions.ts')
    if (!/export async function setProjectCategory\(/.test(actions)) f.push('no server action moves a project to a category')
    if (!/deal_id: created\.data\.id, target_kind: 'client'/.test(actions)) f.push('a project made a deal does not move to Deals')
    const drawer = code('app/(main)/spaces/[slug]/settings/calendar/plan-drawer.tsx')
    if (!/<PlanCategoryField /.test(drawer)) f.push('the project drawer has no Category picker')
    const place = code('app/(main)/spaces/[slug]/settings/plans/plans-place.tsx')
    if (!/PROJECT_CATEGORIES\.filter\(\(cat\) => kind === 'all' \|\| kind === cat\.key\)/.test(place) || !/data-project-category=\{cat\.key\}/.test(place)) f.push('the List does not group projects under To Do, Events and Deals')
    if (/Object\.keys\(dealByPlan\)\.map\(\(id\) => \[id, 'client'\]\)/.test(place)) f.push('a linked deal still overrides the category a person picked')
    return f
  },
  // Projects has a Messages view beside List and Board, the CRM inbox's shape: the Deals down the left, the
  // picked one's full card (message box included) on the right (owner 2026-12-02: "In this view I want List,
  // Board and Messages").
  'SCAN-1555': () => {
    const f = []
    const model = code('lib/calendar/plans-place.ts')
    if (!/PLANS_VIEWS = \['list', 'board', (?:'cards', )?(?:'timeline', )?'messages'\]/.test(model)) f.push('Projects has no Messages view')
    const place = code('app/(main)/spaces/[slug]/settings/plans/plans-place.tsx')
    if (!/\{ value: 'messages', label: 'Messages' \}/.test(place)) f.push('the view toggle does not offer Messages')
    if (!/<PlansMessages/.test(place) || !/aria-label="Deals to message"/.test(place)) f.push('the Messages view has no people list on the left')
    if (!/<PlanDrawer\s+inline/.test(place)) f.push('the picked Deal does not open its full card in place on the right')
    const drawer = code('app/(main)/spaces/[slug]/settings/calendar/plan-drawer.tsx')
    if (!/function PlanCardShell\(/.test(drawer) || !/data-plan-card-inline/.test(drawer)) f.push('the project card cannot draw in place')
    const test = code('app/(main)/spaces/[slug]/settings/plans/plans-place.render.test.tsx')
    if (!test.includes("['List', 'Board', 'Messages']") && !/\['List', 'Board', 'Cards', (?:'Timeline', )?'Messages'\]/.test(test)) f.push('no test pins List, Board, Messages')
    return f
  },
  // The Deal's card carries the emails traded with its person, read from the CRM inbox's own threads, so the
  // Messages tab reads like People & Messages (owner 2026-12-02).
  'SCAN-1556': () => {
    const f = []
    const lib = code('lib/crm/deal-conversation.ts')
    if (!/export async function readDealConversation\(/.test(lib) || !/getWorkspaceThread\(/.test(lib)) f.push("no reader pulls a deal person's emails from the CRM inbox threads")
    const inbox = code('lib/comms/workspace.ts')
    if (!/workspaceConversationIdsFor\(spaceId/.test(lib) || !/t\.spaceId === spaceId/.test(lib) || !/export async function workspaceConversationIdsFor\([\s\S]*?\.eq\('space_id', spaceId\)/.test(inbox)) f.push('the deal conversation is not scoped to the one Space')
    const actions = code('app/(main)/spaces/[slug]/settings/calendar/deal-conversation-actions.ts')
    if (!/resolveStageManagerAccess\(slug\)/.test(actions)) f.push('the deal conversation read is not gated like the message box')
    const drawer = code('app/(main)/spaces/[slug]/settings/calendar/plan-drawer.tsx')
    if (!/<DealConversation /.test(drawer)) f.push("the Deal's card does not show its conversation")
    if (!existsSync(new URL('app/(main)/spaces/[slug]/settings/calendar/deal-conversation.render.test.tsx', root))) f.push('no test pins the conversation on the card')
    return f
  },
  // The project drawer drags wider or narrower from its left edge, the width is remembered, and a phone keeps
  // it full screen (owner 2026-12-02: "make the drawer draggable to make larger / smaller").
  'SCAN-1557': () => {
    const f = []
    const handle = code('components/ui/drawer-resize-handle.tsx')
    if (!/export function DrawerResizeHandle\(/.test(handle) || !/setProperty\('--drawer-w'/.test(handle)) f.push('there is no drag handle that sets the drawer width')
    if (!/localStorage\.setItem\(key/.test(handle)) f.push('the drawer width is not remembered')
    if (!/hidden [^"]*sm:flex/.test(handle)) f.push('the handle shows on a phone, where the drawer should stay full screen')
    const drawer = code('app/(main)/spaces/[slug]/settings/calendar/plan-drawer.tsx')
    if (!/<DrawerResizeHandle storageKey=/.test(drawer) || !/sm:max-w-\[var\(--drawer-w,36rem\)\]/.test(drawer)) f.push('the project drawer does not use the drag handle')
    if (!existsSync(new URL('components/ui/drawer-resize-handle.test.tsx', root))) f.push('no test pins the resize')
    return f
  },
}

const id = process.argv[2]
if (!id || !PROBES[id]) {
  console.error(`usage: node scripts/probes/console-rail-order-2026-12-02.mjs <${Object.keys(PROBES).join('|')}>`)
  process.exit(2)
}
const f = PROBES[id]()
if (f.length) {
  console.error(`${id} FAIL\n - ${f.join('\n - ')}`)
  process.exit(1)
}
console.log(`${id} ok`)
