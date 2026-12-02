#!/usr/bin/env node
// The Calendar and Today simplify pass (owner 2026-12-01: "fully simplify and clarify"; the audit is
// https://claude.ai/artifact/HWZMCDVCnYyoScjYByZWx4 and its four cards were all answered that day). One
// probe per row: `node scripts/probes/calendar-today-simplify-2026-12-01.mjs <ID>`. Each reads the code a
// teammate runs through and exits 1 (FAIL) while the clutter its row names still stands.
import { existsSync, readFileSync } from 'node:fs'

const root = new URL('../../', import.meta.url)
const has = (p) => existsSync(new URL(p, root))
const code = (p) =>
  (has(p) ? readFileSync(new URL(p, root), 'utf8') : '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')

const PROBES = {
  // Today draws three sections (Do now, Decide, Later), Later is folded, and a to-do nobody has is one
  // line on Mine instead of a row under Decide.
  'SCAN-1450': () => {
    const f = []
    const core = code('lib/work/needs-you-core.ts')
    if (!/NEEDS_YOU_SECTIONS: readonly NeedsYouSectionKey\[\] = \['now', 'decide', 'later'\]/.test(core)) f.push('Today does not draw exactly Do now, Decide and Later')
    for (const old of ['Tagged me', 'Waiting on others', 'Not scheduled yet', 'Coming up']) {
      if (new RegExp(`: '${old}'`).test(core)) f.push(`Today still has a "${old}" heading`)
    }
    if (/rows\.decide\.push\(todo\)/.test(core)) f.push('a to-do nobody has still sits under Decide')
    if (!/unclaimed \+= 1/.test(core)) f.push('the to-dos nobody has are not counted')
    const board = code('components/work/today-board.tsx')
    if (!/<details[^>]*data-today-later/.test(board)) f.push('Later is not folded')
    if (!/data-today-unclaimed/.test(board)) f.push('Mine has no line for the to-dos nobody has')
    if (!/\['now', 'decide'\]/.test(code('lib/work/today-digest-core.ts'))) f.push('the morning digest does not mirror Do now and Decide')
    return f
  },
  // The week by Today is seven day columns with no hour rows, and each row has a Move menu (Today,
  // Tomorrow, Next week, pick a day) in place of the day-and-time popover.
  'SCAN-1451': () => {
    const f = []
    const week = code('components/work/today-week.tsx')
    const core = code('lib/work/today-week-core.ts')
    if (/HOURS|hourLabel|slotMinute/.test(week) || /WEEK_FIRST_HOUR|slotMinute/.test(core)) f.push('the week by Today still has hour rows')
    if (!/grid-cols-7/.test(week)) f.push('the week is not seven day columns')
    const board = code('components/work/today-board.tsx')
    if (!/<MoveMenu\b/.test(board) || !/moveChoices\(today\)/.test(board)) f.push('a row has no Move menu with quick days')
    if (/type="time"/.test(board)) f.push('a row still asks for a time of day')
    if (!/'Tomorrow'/.test(core) || !/'Next week'/.test(core)) f.push('the Move menu does not offer Tomorrow and Next week')
    return f
  },
  // The team strip waits for a team (two people holding to-dos), the section headings carry no count
  // badges, and Today says "project", not "Plan".
  'SCAN-1452': () => {
    const f = []
    const strip = code('components/work/workload-strip.tsx')
    if (!/model\.holders < 2\) return null/.test(strip)) f.push('the team strip shows for one person')
    if (!/row\.open > 0/.test(strip)) f.push('the team strip gives a card to people with nothing open')
    const board = code('components/work/today-board.tsx')
    if (/<Badge\b/.test(board)) f.push('Today still badges its section headings')
    if (/A shared Plan/.test(code('lib/work/needs-you-core.ts'))) f.push('Today still says "A shared Plan"')
    return f
  },
  // One count of what is waiting: the line above the calendar is Today's own summary, and the calendar
  // has no counting rule of its own left.
  'SCAN-1453': () => {
    const f = []
    const suite = code('components/calendar-suite/calendar-suite.tsx')
    if (/needsYouSummary|from '@\/lib\/calendar\/planner\/needs-you'/.test(suite)) f.push('the calendar still counts what is waiting by its own rule')
    if (/export function needsYouSummary/.test(code('lib/calendar/planner/needs-you.ts'))) f.push('the calendar keeps a second summary of what is waiting')
    const line = code('components/calendar-suite/calendar-today-line.tsx')
    if (!/loadNeedsYou\(\{ viewerId, scope: \{ space \}, who: 'mine' \}\)/.test(line)) f.push('the line above the calendar does not read Today')
    for (const page of ['app/(main)/spaces/[slug]/settings/calendar/page.tsx', 'app/(main)/spaces/[slug]/(profile)/calendar/page.tsx']) {
      if (!/<CalendarTodayLine\b/.test(code(page))) f.push(`${page} does not show Today's count above the calendar`)
    }
    return f
  },
  // The calendar reads four kinds (Event, Pencil, Busy, To-do) and shows four tiles; a date does not
  // set a stage.
  'SCAN-1454': () => {
    const f = []
    const model = code('lib/calendar/planner/suite-model.ts')
    const tiles = [...model.matchAll(/\{ key: '(\w+)', label: '([^']+)'/g)].map((m) => m[2])
    if (tiles.join(',') !== 'Events,Pencils,Busy,To-dos') f.push(`the Show tiles are ${tiles.join(', ') || 'missing'}, not Events, Pencils, Busy, To-dos`)
    const kinds = code('lib/calendar/planner/kinds.ts')
    if (/word: '(Private|Unavailable)'/.test(kinds)) f.push('the calendar still words a date Private or Unavailable')
    if (!/export function calendarLook\(/.test(kinds)) f.push('planning and production dates keep looks of their own on the calendar')
    for (const file of ['lib/calendar/planner/chip.ts', 'components/calendar-suite/suite-chip.tsx', 'components/calendar-suite/suite-agenda.tsx']) {
      if (!/calendarLook\(/.test(code(file))) f.push(`${file} does not draw the four calendar kinds`)
    }
    const quick = code('components/calendar-suite/suite-quick.tsx')
    if (/label: '(Private|Unavailable)'/.test(quick) || !/label: 'Busy'/.test(quick)) f.push('quick add does not offer Pencil, Busy and To-do')
    const details = code('components/calendar-suite/suite-details.tsx')
    if (/edit\(\{ stage: next \}\)/.test(details)) f.push('a date still sets its own stage')
    if (/SharedRollup/.test(code('components/calendar-suite/suite-rail.tsx'))) f.push('the rail still lists a Shared with Spaces roll-up')
    return f
  },
  // One way to add: the rail's button and the P key open the same card a click on a day opens, and
  // the bar in the header says Search.
  'SCAN-1455': () => {
    const f = []
    const suite = code('components/calendar-suite/calendar-suite.tsx')
    if (!/onAdd=\{openAdd\}/.test(suite) || /onPencil=/.test(suite)) f.push('the rail button opens a sheet of its own instead of the add card')
    if (!/action\.type === 'pencil'\) openAdd\(\)/.test(suite)) f.push('the P key opens a sheet of its own instead of the add card')
    const rail = code('components/calendar-suite/suite-rail.tsx')
    if (/>Pencil it in</.test(rail)) f.push('the rail button still says Pencil it in')
    const quick = code('components/calendar-suite/suite-quick.tsx')
    if (!/type="date"/.test(quick)) f.push('the add card cannot change its day')
    if (!/More dates and a template/.test(quick)) f.push('the add card has no door to the full sheet, or still says playbook')
    if (/Ask Vera or search/.test(code('components/calendar-suite/suite-header.tsx'))) f.push('the header bar still says "Ask Vera or search"')
    return f
  },
  // HYG-117, re-pinned by SCAN-1456: a Space owner sees their own to-dos somewhere. That place is Today
  // now (the To-dos drawer under the calendar is gone), and ticking one off is still a gated,
  // Space-scoped write.
  'HYG-117': () => {
    const f = []
    const today = code('app/(main)/spaces/[slug]/settings/today/page.tsx')
    if (!/loadNeedsYou\(/.test(today) || !/<TodayBoard\b/.test(today)) f.push('a Space owner has no list of their own to-dos: Today does not load and draw them')
    if (!/setSpaceTaskDone\(row\.space\.slug, row\.id/.test(code('components/work/today-board.tsx'))) f.push('an owner cannot tick a to-do off on Today')
    const act = code('app/(main)/spaces/[slug]/settings/calendar/task-actions.ts')
    const i = act.indexOf('export async function setSpaceTaskDone(')
    const j = act.indexOf('export async function ', i + 10)
    const body = i < 0 ? '' : act.slice(i, j < 0 ? act.length : j)
    if (!body.includes('resolveEditor(slug)')) f.push('setSpaceTaskDone does not prove the caller may edit this Space')
    if (!body.includes('spaceId: editor.spaceId')) f.push('setSpaceTaskDone does not scope the write to this Space')
    return f
  },
  // The line under the calendar is quiet, settings is four rows, and the calendar says project and
  // template.
  'SCAN-1456': () => {
    const f = []
    const page = code('app/(main)/spaces/[slug]/settings/calendar/page.tsx')
    if (/key: 'todos'|key: 'plans'|SpaceTodosPanel/.test(page)) f.push('the calendar page still has a To-dos or Projects door under it')
    if (!/key: 'events' as const[^\n]*quiet: true/.test(page)) f.push('Manage events still has a button on the line under the calendar')
    const doors = code('app/(main)/spaces/[slug]/settings/calendar/calendar-doors.tsx')
    if (/Also here/.test(doors) || !/shown\.length \?/.test(doors)) f.push('the line under the calendar shows when it has nothing to say')
    const settings = code('components/calendar-suite/suite-settings.tsx')
    if ((settings.match(/<section /g) ?? []).length !== 4) f.push('calendar settings is not four rows')
    if (!/syncOn \? <CalendarSyncSoon/.test(settings)) f.push('calendar settings lists sync rows while sync is switched off')
    if (/Spaces you plan with/.test(settings)) f.push('calendar settings still counts the Spaces you plan with')
    if (!/desk=events/.test(settings)) f.push('calendar settings has no door to Manage events')
    if (/CalendarSubscribeMenu/.test(code('components/calendar-suite/suite-rail.tsx'))) f.push('Subscribe still sits at the foot of the sidebar')
    const details = code('components/calendar-suite/suite-details.tsx')
    if (/Open Plan|'Cancel the Plan'|label="Plan title"/.test(details)) f.push('the details panel still says Plan')
    if (/[Pp]laybook<|label="Playbook"/.test(code('components/calendar-suite/suite-pencil.tsx'))) f.push('the full add sheet still says playbook')
    return f
  },
  // While the morning digest is on, the Pencil warning is not a notice of its own.
  'SCAN-1457': () => {
    const f = []
    if (!/left === 1 && !opts\.digest \? 'warn' : 'hold'/.test(code('lib/calendar/hold-lapse-core.ts'))) f.push('a Pencil warning still pushes at once while the morning digest is on')
    if (!/holdMove\(plan\.hold_until, space\.today, \{ digest: envFlag\('TODAY_DIGEST_ENABLED'\) \}\)/.test(code('lib/calendar/hold-lapse.ts'))) f.push('the hold sweep does not read the digest switch')
    if (!/DIGEST_SECTIONS = \['now', 'decide'\]/.test(code('lib/work/today-digest-core.ts'))) f.push('the digest does not carry Decide, where a Pencil about to end sits')
    return f
  },
}

const id = process.argv[2]
const probe = PROBES[id]
if (!probe) {
  console.error(`no probe for ${id ?? '(none)'}; known: ${Object.keys(PROBES).join(', ')}`)
  process.exit(2)
}
const fails = probe()
if (fails.length) {
  console.log(`FAIL ${id}\n- ${fails.join('\n- ')}`)
  process.exit(1)
}
console.log(`PASS ${id}`)
