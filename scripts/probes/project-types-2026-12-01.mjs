#!/usr/bin/env node
// Projects carry a type, dates and a status (owner 2026-12-01: "Deals can be a type of project. Event can
// be another. Feature Request another"; status ruling: On track, At risk, Blocked, Done plus an automatic
// Overdue; ADR-2001). `node scripts/probes/project-types-2026-12-01.mjs <ID>` exits 1 while the gap stands.
import { existsSync, readFileSync } from 'node:fs'

const root = new URL('../../', import.meta.url)
const read = (p) => (existsSync(new URL(p, root)) ? readFileSync(new URL(p, root), 'utf8') : '')

const PROBES = {
  // The table takes the new types, the dates and the status, every open deal gets its project, and the
  // app has one pure reading of status and Overdue.
  'SCAN-1414': () => {
    const f = []
    const sql = read('supabase/migrations/20270346900000_project_types_dates_status.sql')
    if (!/'client', 'feature', 'general'/.test(sql)) f.push('the type check does not take feature and general')
    if (!/add column if not exists due_on date/.test(sql) || !/add column if not exists start_on date/.test(sql)) f.push('no start and due days')
    if (!/check \(status in \('on_track', 'at_risk', 'blocked', 'done'\)\)/.test(sql)) f.push('status does not take the four owner-picked values')
    if (!/insert into public\.space_plans[\s\S]*from public\.crm_deals d/.test(sql)) f.push('open deals get no project')
    if (!read('supabase/tests/project_types_dates_status.test.sql').includes('overdue is never stored')) f.push('no pgTAP guard')
    const types = read('lib/database.types.ts')
    const block = types.slice(types.indexOf('      space_plans: {'), types.indexOf('Relationships:', types.indexOf('      space_plans: {')))
    if (!/due_on: string \| null/.test(block) || !/status: string/.test(block)) f.push('the generated types miss the new columns')
    const status = read('lib/calendar/project-status.ts')
    if (!/export function isProjectOverdue/.test(status) || !/'on_track', 'at_risk', 'blocked', 'done'/.test(status)) f.push('no pure status and Overdue reading')
    return f
  },
}

const id = process.argv[2]
const probe = PROBES[id]
if (!probe) {
  console.error(`unknown id ${id}; known: ${Object.keys(PROBES).join(', ')}`)
  process.exit(2)
}
const fails = probe()
if (fails.length) {
  console.error(`FAIL ${id}: ${fails.join('; ')}`)
  process.exit(1)
}
console.log(`PASS ${id}`)
