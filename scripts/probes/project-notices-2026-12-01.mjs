#!/usr/bin/env node
// Project notices that reach the person and open the project (owner 2026-12-01: "SEAMLESSLY integrate
// with calendar and team member tagging"; unified plan, phase 1). Exits 1 while the gap stands.
// Usage: node scripts/probes/project-notices-2026-12-01.mjs SCAN-1416
import { existsSync, readFileSync } from 'node:fs'

const root = new URL('../../', import.meta.url)
const code = (p) =>
  (existsSync(new URL(p, root)) ? readFileSync(new URL(p, root), 'utf8') : '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')

const PROBES = {
  'SCAN-1416': () => {
    const f = []
    const notify = code('lib/calendar/plan-notify.ts')
    const core = code('lib/calendar/plan-notify-core.ts')
    const actions = code('app/(main)/spaces/[slug]/settings/calendar/plan-actions.ts')
    const collab = code('app/(main)/spaces/[slug]/settings/calendar/collaborator-actions.ts')
    if (!/settings\/plans\?plan=/.test(core)) f.push('a project notice has no address that opens the project drawer')
    // Every push a project sends to a person must open the project, never the bare calendar settings.
    const sends = notify.match(/routeNotification\(\s*'plan\.(?:comment|assign)'[\s\S]*?\)\s*\n/g) ?? []
    if (sends.length === 0 || sends.some((s) => !/planDrawerPath\(/.test(s))) f.push('a comment or hand-over notice still opens the calendar settings page, not the project')
    if (!/event: 'plan\.member'/.test(collab)) f.push('adding a collaborator tells nobody')
    if (!/case 'plan\.owner'/.test(notify)) f.push('there is no notice for a new project owner')
    const notes = actions.match(/export async function editPlanText[\s\S]*?\n}\n/)?.[0] ?? ''
    if (!/notifyPlanMentions\(/.test(notes)) f.push("an @ tag in a project's notes tells nobody")
    return f
  },
}

const id = process.argv[2]
if (!id || !PROBES[id]) {
  console.error(`usage: node scripts/probes/project-notices-2026-12-01.mjs <${Object.keys(PROBES).join('|')}>`)
  process.exit(2)
}
const f = PROBES[id]()
if (f.length) {
  console.error(`${id} FAIL\n - ${f.join('\n - ')}`)
  process.exit(1)
}
console.log(`${id} ok`)
