#!/usr/bin/env node
// LIVE-4099 (owner 2026-12-16, "The projects pages are loading super slow"). Pins the consequence in
// the tree: the read policy on space_plans asks who you are once per statement (sub-selects Postgres
// plans as InitPlans) instead of calling a helper with each row's columns, a behaviour test proves
// every seat still reads the same rows as the row helper, and a page reads the project list once.
import { existsSync, readFileSync } from 'node:fs'

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const sql = read('supabase/migrations/20270350050000_space_plans_read_checks_once.sql')
const test = read('supabase/tests/space_plans_read_checks_once.test.sql')
const suite = read('lib/calendar/team-suite.ts')
const loader = read('lib/calendar/admin-calendar.ts')
const bad = []

const policy = (sql.split('alter policy space_plans_space_read on public.space_plans')[1] ?? '').split(';')[0]
if (!policy) bad.push('no migration changes the read policy on space_plans')
if (/can_read_plan_row\(|plan_is_shared_with_me\(|is_space_admin\(|can_write_space_content\(/.test(policy)) {
  bad.push('the read policy still calls a helper with a row\'s columns')
}
for (const once of [
  /\(select private\.get_my_web_role\(\)\) in \('admin', 'janitor'\)/,
  /space_id = any \(\(select private\.my_space_ids\('admin'\)\)/,
  /visibility = 'team' and space_id = any \(\(select private\.my_space_ids\('write'\)\)/,
  /space_id = any \(\(select private\.my_space_ids\('seat'\)\)/,
  /owner_profile_id = \(select private\.get_my_profile_id\(\)\)/,
  /id = any \(\(select private\.my_plan_seat_ids\(\)\)/,
  /id = any \(\(select private\.my_shared_plan_ids\(\)\)/,
]) {
  if (!once.test(policy)) bad.push(`the read policy lost an arm: ${once.source}`)
}
for (const fn of ['my_space_ids', 'my_plan_seat_ids', 'my_shared_plan_ids']) {
  const body = (sql.split(`create or replace function private.${fn}(`)[1] ?? '').split('$$;')[0]
  if (!/stable\s+security definer\s+set search_path/.test(body)) bad.push(`private.${fn} is not a STABLE SECURITY DEFINER helper with a search path`)
  if (!new RegExp(`grant execute on function private\\.${fn}\\([a-z]*\\) to anon, authenticated`).test(sql)) {
    bad.push(`private.${fn} is not granted to the roles the policy runs as`)
  }
}
if (/drop policy|drop function/.test(sql)) bad.push('the migration drops something')
if (!/select plan\(18\)/.test(test) || (test.match(/same rows as the (row helper|old rule)/g) ?? []).length < 7) {
  bad.push('no behaviour test compares each seat with the old rule row for row')
}
if (!/withPlans: false/.test(suite)) bad.push('the calendar suite still has its calendar loader read the project list a second time')
if (!/opts\.withPlans !== false \? listSpacePlans\(spaceId\)/.test(loader)) bad.push('the calendar loader cannot skip the project list')

if (bad.length) {
  console.error(`LIVE-4099 FAIL\n - ${bad.join('\n - ')}`)
  process.exit(1)
}
console.log('LIVE-4099 ok')
