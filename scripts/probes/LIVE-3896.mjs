#!/usr/bin/env node
// LIVE-3896 (owner 2026-12-15: saved views, "fixed fields plus Labels", priority). Pins the consequence in
// the tree: one migration makes the saved views table with team-only, maker-owned rows, gives to-dos a
// priority from a fixed list, and gives projects and to-dos labels, with a behaviour test beside it.
import { existsSync, readFileSync } from 'node:fs'

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const sql = read('supabase/migrations/20270350020000_work_views.sql')
const test = read('supabase/tests/space_work_views.test.sql')
const grants = read('scripts/table-grants.txt')
const bad = []

if (!/create table if not exists public\.space_work_views/.test(sql)) bad.push('there is no saved views table')
if (!/alter table public\.space_work_views enable row level security/.test(sql)) bad.push('the saved views table has no row level security')
for (const p of ['read', 'insert', 'update', 'delete']) {
  if (!new RegExp(`create policy space_work_views_${p} on public\\.space_work_views`).test(sql)) bad.push(`saved views have no ${p} rule`)
}
if (!/shared or owner_profile_id = private\.get_my_profile_id\(\)/.test(sql)) bad.push('a private view is not kept to its maker')
if (!/revoke all on table public\.space_work_views from anon/.test(sql)) bad.push('a signed-out visitor is not shut out of saved views')
if (!/priority in \('low', 'medium', 'high', 'urgent'\)/.test(sql)) bad.push('a to-do has no priority from a fixed list')
if (!/alter table public\.crm_tasks add column if not exists labels/.test(sql) || !/alter table public\.space_plans add column if not exists labels/.test(sql)) bad.push('projects and to-dos have no labels')
if (!/select plan\(16\)/.test(test) || !/a teammate reads the shared view and not the private one/.test(test)) bad.push('no behaviour test proves who reads a saved view')
if (!/^space_work_views\s+authenticated$/m.test(grants)) bad.push('the saved views table has no grant verdict')

if (bad.length) {
  console.error(`LIVE-3896 FAIL\n - ${bad.join('\n - ')}`)
  process.exit(1)
}
console.log('LIVE-3896 ok')
