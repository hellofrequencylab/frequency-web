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
    for (const title of ['Overdue', 'Today', 'Tagged me', 'Waiting on others', 'Not scheduled yet', 'Decide']) {
      if (!new RegExp(`: '${title}'`).test(core)) f.push(`Today has no "${title}" section`)
    }
    if (!/\['overdue', 'today', 'tagged', 'waiting', 'unscheduled', 'decide'/.test(core)) f.push('the sections are not in the plan order')
    if (!/plansPlaceHref\(slug, \{ plan: planId \}\)/.test(core)) f.push('a project row does not open the Projects drawer')
    if (!/isProjectOverdue/.test(core) || !/'blocked'/.test(core) || !/'at-risk'/.test(core)) f.push('a late, blocked or at-risk project does not show on Today')
    const load = code('lib/work/needs-you.ts')
    if (!/\.eq\('type', 'mention'\)[\s\S]*\.eq\('reference_type', 'plan'\)/.test(load)) f.push('the loader does not read the viewer’s project tags')
    const board = code('components/work/today-board.tsx')
    if (!/<TagRow\b/.test(board) || !/archiveNotice\(/.test(board)) f.push('a tag on Today cannot be read or marked done')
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
