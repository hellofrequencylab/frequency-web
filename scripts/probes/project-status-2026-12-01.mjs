#!/usr/bin/env node
// Project status is Active, Deferred or Done (owner ruling 2026-12-01 23:01Z, ADR-2001). One probe per row:
// `node scripts/probes/project-status-2026-12-01.mjs <ID>`. Exits 1 (FAIL) while the gap its row names stands.
import { existsSync, readFileSync } from 'node:fs'

const root = new URL('../../', import.meta.url)
const has = (p) => existsSync(new URL(p, root))
const code = (p) =>
  (has(p) ? readFileSync(new URL(p, root), 'utf8') : '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')

const PROBES = {
  'LIVE-2652': () => {
    const f = []
    const status = code('lib/calendar/project-status.ts')
    if (!/PROJECT_STATUSES = \['active', 'deferred', 'done'\] as const/.test(status)) f.push('the app still offers the four old status words')
    if (!/=== 'active' && due < todayKey/.test(status)) f.push('a Deferred project can still read Overdue')
    const sql = code('supabase/migrations/20270346960000_project_status_active_deferred_done.sql')
    if (!/check \(status in \('active', 'deferred', 'done'\)\)/.test(sql)) f.push('the database still takes on_track, at_risk and blocked')
    if (!/set status = 'active'\s+where status in \('on_track', 'at_risk', 'blocked'\)/.test(sql)) f.push('the old words are not carried over to active')
    return f
  },
}

const id = process.argv[2]
const probe = PROBES[id]
if (!probe) {
  console.error(`unknown row ${id}`)
  process.exit(2)
}
const gaps = probe()
if (gaps.length) {
  console.error(`${id} FAIL`)
  for (const g of gaps) console.error(` - ${g}`)
  process.exit(1)
}
console.log(`${id} ok`)
