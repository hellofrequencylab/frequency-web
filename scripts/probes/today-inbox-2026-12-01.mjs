#!/usr/bin/env node
// Today as the one inbox (Phase 4 of the unified Projects, Calendar and Team plan, owner 2026-12-01: "Do
// the cohesive system overhaul"; notices ruling: tags and hand-overs at once, the rest in one morning
// digest). One probe per row: `node scripts/probes/today-inbox-2026-12-01.mjs <ID>`. Each reads the code a
// teammate runs through and exits 1 (FAIL) while the gap its row names still stands.
import { existsSync, readFileSync } from 'node:fs'

const root = new URL('../../', import.meta.url)
const has = (p) => existsSync(new URL(p, root))
const code = (p) =>
  (has(p) ? readFileSync(new URL(p, root), 'utf8') : '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')

const PROBES = {
  // Today has the plan's sections, reads the viewer's tags, flags an owner's late, blocked or at-risk
  // project, and every project row opens the Projects drawer.
  'SCAN-1414': () => {
    const f = []
    const core = code('lib/work/needs-you-core.ts')
    // Three sections over the plan's seven buckets since SCAN-1450 (owner 2026-12-01: "Three: Do now, Decide, Later").
    for (const title of ['Do now', 'Decide', 'Later']) {
      if (!new RegExp(`: '${title}'`).test(core)) f.push(`Today has no "${title}" section`)
    }
    if (!/\['overdue', 'today', 'tagged', 'waiting', 'unscheduled', 'decide'/.test(core)) f.push('the buckets are not in the plan order')
    if (!/plansPlaceHref\(slug, \{ plan: planId \}\)/.test(core)) f.push('a project row does not open the Projects drawer')
    if (!/isProjectOverdue/.test(core) || !/'blocked'/.test(core) || !/'at-risk'/.test(core)) f.push('a late, blocked or at-risk project does not show on Today')
    const load = code('lib/work/needs-you.ts')
    if (!/\.eq\('type', 'mention'\)[\s\S]*\.eq\('reference_type', 'plan'\)/.test(load)) f.push('the loader does not read the viewer’s project tags')
    const board = code('components/work/today-board.tsx')
    if (!/<TagRow\b/.test(board) || !/archiveNotice\(/.test(board)) f.push('a tag on Today cannot be read or marked done')
    return f
  },
  // A to-do left on an archived project no longer shows on Today (or in the digest, which reads the same
  // model): the model skips a to-do whose project the Space does not hold, unless it was shared in.
  'SCAN-1429': () => {
    const f = []
    const core = code('lib/work/needs-you-core.ts')
    if (!/if \(t\.planId && !planTitle\.has\(t\.planId\) && !t\.sharedFrom\) continue/.test(core)) f.push('a to-do on an archived project still shows on Today')
    if (!/drops to-dos on an archived project/.test(code('lib/work/needs-you-core.test.ts'))) f.push('no test pins it')
    return f
  },
  // Drag from Today onto the week: Today draws the coming week by its list, a to-do can be picked up,
  // and a drop writes through the calendar's own to-do move (one store, never a copy). Since SCAN-1451
  // (owner 2026-12-01: "Seven day columns, no hours") the drop is on a day and the row has a Move menu.
  'SCAN-1430': () => {
    const f = []
    const week = code('components/work/today-week.tsx')
    if (!/onDragOver=/.test(week) || !/onDrop=/.test(week)) f.push('the week by Today takes no drop')
    const board = code('components/work/today-board.tsx')
    if (!/<TodayWeek\b/.test(board)) f.push('Today does not show the week')
    if (!/draggable: true/.test(board)) f.push('a to-do on Today cannot be picked up')
    if (!/moveSpaceTodo\(row\.space\.slug, row\.id, day, startMin\)/.test(board)) f.push('a drop does not save through the calendar’s to-do move')
    if (!/<MoveMenu\b/.test(board)) f.push('a phone or keyboard has no way to move a to-do to a day')
    if (!/startMin: due && t\.startMinute != null/.test(code('lib/work/needs-you-core.ts'))) f.push('Today does not know when a to-do is planned')
    return f
  },
  // One morning digest: a daily cron sends each teammate their own Today (email and push) behind a switch,
  // built from the one needs-you model, and the separate overdue push stands down while it is on.
  'SCAN-1425': () => {
    const f = []
    const crons = JSON.parse(readFileSync(new URL('vercel.json', root), 'utf8')).crons ?? []
    if (!crons.some((c) => c.path === '/api/cron/today-digest')) f.push('no daily today-digest cron in vercel.json')
    const route = code('app/api/cron/today-digest/route.ts')
    if (!/todayDigestEnabled\(\)/.test(route) || !/runTodayDigests\(/.test(route)) f.push('the cron does not run the digest behind its switch')
    const send = code('lib/work/today-digest.ts')
    if (!/buildNeedsYou\(/.test(send)) f.push('the digest does not read the one needs-you model')
    if (!/routeNotification\('today\.digest'/.test(send) || !/enqueueEmail\(/.test(send)) f.push('the digest sends no push or no email')
    if (!/resolveSendGate\(/.test(send) || !/kind: 'today_digest'/.test(send)) f.push('the digest skips the send gate or the once-a-day log')
    if (!/envFlag\('TODAY_DIGEST_ENABLED'\)\) await nudgeOverdue/.test(code('lib/calendar/hold-lapse.ts'))) f.push('the overdue push still fires beside the digest')
    if (!/^TODAY_DIGEST_ENABLED=$/m.test(has('.env.example') ? readFileSync(new URL('.env.example', root), 'utf8') : '')) f.push('.env.example does not list TODAY_DIGEST_ENABLED')
    if (!/## Morning digest/.test(code('docs/RUNBOOKS.md'))) f.push('docs/RUNBOOKS.md has no Morning digest gate')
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
