#!/usr/bin/env node
// Projects, simplified (owner 2026-12-01: "fully simplify and clarify"; audit rulings of 23:01Z).
// One probe per row of the simplify build. Exits 1 while the gap stands.
// Usage: node scripts/probes/projects-simplify-2026-12-01.mjs SCAN-1436
import { existsSync, readFileSync } from 'node:fs'

const root = new URL('../../', import.meta.url)
const code = (p) =>
  (existsSync(new URL(p, root)) ? readFileSync(new URL(p, root), 'utf8') : '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')

const PAGE = 'app/(main)/spaces/[slug]/settings/plans/page.tsx'
const PLACE = 'app/(main)/spaces/[slug]/settings/plans/plans-place.tsx'

const PROBES = {
  // The Projects page leads with projects: no team workload strip above it, one word ("Type") for what a
  // project is, and a page line that fits every type, not only events.
  'SCAN-1436': () => {
    const f = []
    const page = code(PAGE)
    const place = code(PLACE)
    if (/WorkloadStrip/.test(page)) f.push('the team workload strip still sits above Projects (it lives on Today)')
    if (/first Pencil to opening night/.test(page)) f.push('the page line still describes only events')
    if (/>\s*Kind\s*</.test(place) || /aria-label="Kind of project"/.test(place)) f.push('the page still says "Kind" where the rest of Projects says "Type"')
    if (!/<WorkloadStrip /.test(code('app/(main)/spaces/[slug]/settings/today/page.tsx'))) f.push('Today lost the team workload')
    return f
  },
  // Four type chips (All, To Do, Events, Deals; owner 2026-12-02 renamed Other to To Do and put it second) and a search box, in place of seven chips.
  'SCAN-1437': () => {
    const f = []
    const model = code('lib/calendar/plans-place.ts')
    const labels = [...model.matchAll(/\{ key: '[a-z]+', label: '([^']+)', targets:/g)].map((m) => m[1])
    // Owner 2026-12-15 card "Deals in their own saved view" (LIVE-3916): the first chip is the team's own Projects, without the deals, so it no longer reads All.
    if (labels.join(', ') !== 'Projects, To Do, Events, Deals') f.push(`the chips read ${labels.join(', ')}, not Projects, To Do, Events, Deals`)
    if (!/RETIRED_CHIPS\.includes/.test(model)) f.push('a link to a retired chip no longer lands under To Do')
    const place = code(PLACE)
    if (!/type="search"/.test(place) || !/matchesProjectSearch\(c\.title, search\)/.test(place)) f.push('Projects has no search box that narrows the list by title')
    return f
  },
  // List first, then Board. No Templates tab (Templates live inside Start a project). The Timeline half of
  // this pin was reversed by the owner on 2026-12-15 ("timeline views"); the old plans-timeline.tsx stays gone
  // and the Timeline now draws from components/work-views/timeline.tsx.
  'SCAN-1438': () => {
    const f = []
    const model = code('lib/calendar/plans-place.ts')
    if (!/PLANS_VIEWS = \['list', 'board'(, 'cards')?(, 'timeline')?(, 'messages')?\]/.test(model)) f.push('the Projects views do not start List then Board')
    if (!/: 'list'\n\}/.test(model)) f.push('a plain Projects link does not open the List')
    if (existsSync(new URL('app/(main)/spaces/[slug]/settings/plans/plans-timeline.tsx', root))) f.push('the Timeline tab is still there')
    const place = code(PLACE)
    if (/view === 'templates'/.test(place)) f.push('the page still draws a Templates tab')
    if (!/data-start-templates/.test(place) || !/<PlanTemplates/.test(place)) f.push('Start a project does not carry the Templates')
    if (!/<StartPlanButton slug=\{space\.slug\} playbooks=\{loaded\.playbooks\}/.test(code(PAGE))) f.push('the Start a project button is not handed the Templates')
    if (!/calendarProjectSpans/.test(code('components/calendar-suite/suite-month.tsx'))) f.push('the Calendar no longer draws dated projects')
    return f
  },
  // Every project has an owner, Start a project asks for one and a due day, and undated live projects
  // lead the List under Needs a date.
  'SCAN-1439': () => {
    const f = []
    const actions = code('app/(main)/spaces/[slug]/settings/calendar/project-deal-actions.ts')
    if (!/rawProfileId === null \|\| rawProfileId === ''\) return fail\(/.test(actions)) f.push('a project can still be left with no owner')
    const place = code(PLACE)
    if (/label: 'Nobody'/.test(place)) f.push('the card panel still offers Nobody as an owner')
    if (/label: 'Unassigned'/.test(code('app/(main)/spaces/[slug]/settings/calendar/plan-owner-field.tsx'))) f.push('the drawer still offers Unassigned as an owner')
    if (!/-owner`\} value=\{owner\}/.test(place) || !/type="date" value=\{dueOn\}/.test(place)) f.push('Start a project does not ask for an owner and a due day')
    if (!/export function needsADate\(/.test(code('lib/calendar/plans-place.ts')) || !/data-needs-a-date/.test(place)) f.push('undated projects do not lead the List under Needs a date')
    if (!/team=\{loaded\.suite\.team\} viewerId=\{viewerProfileId\}/.test(code(PAGE))) f.push('the Start a project button does not know the team')
    return f
  },
  // The project drawer is one page shaped by the type: no tabs, event blocks on events, the deal on deals.
  'SCAN-1504': () => {
    const f = []
    const d = code('app/(main)/spaces/[slug]/settings/calendar/plan-drawer.tsx')
    if (/data-plan-tab=|PLAN_TABS|SegmentedControl/.test(d)) f.push('the project drawer still splits a project across tabs')
    if (!/export function projectShape\(/.test(code('lib/calendar/plans-place.ts')) || !/const shape = projectShape\(/.test(d)) f.push('the drawer does not shape itself by the project type')
    if (!/shape === 'event' && \(<>\s*\n[\s\S]{0,400}<FindATimePanel/.test(d)) f.push('Find a time shows on projects that are not events')
    if (!/shape === 'event' && \(plan\.stage === 'pencil'/.test(d)) f.push('Pencil dates show on projects that are not events')
    if (!/shape === 'deal' && dealSection/.test(d)) f.push('a deal does not lead with its deal')
    if (!/<details[^>]*data-plan-history/.test(d) || !/<details[^>]*data-plan-more/.test(d)) f.push('History and the rarely used actions are not folded away')
    return f
  },
}

const id = process.argv[2]
if (!id || !PROBES[id]) {
  console.error(`usage: node scripts/probes/projects-simplify-2026-12-01.mjs <${Object.keys(PROBES).join('|')}>`)
  process.exit(2)
}
const f = PROBES[id]()
if (f.length) {
  console.error(`${id} FAIL\n - ${f.join('\n - ')}`)
  process.exit(1)
}
console.log(`${id} ok`)
