#!/usr/bin/env node
// LIVE-3930 (owner 2026-12-15, Projects redesign build brief, step 1). Pins the consequence in the tree:
// one migration gives a project a visibility and an accepted_at, puts the read rule in one SECURITY
// DEFINER helper, applies it to everything that hangs off a project, and a behaviour test proves an
// Admin, an Editor and a Collaborator each read what the owner ruled.
import { existsSync, readFileSync } from 'node:fs'

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const sql = read('supabase/migrations/20270350030000_private_projects_and_triage.sql')
const test = read('supabase/tests/private_projects_and_triage.test.sql')
const types = read('lib/database.types.ts')
const bad = []

if (!/add column if not exists visibility text not null default 'team'/.test(sql)) bad.push('a project has no visibility')
if (!/check \(visibility in \('team', 'private'\)\)/.test(sql)) bad.push('visibility is not held to team or private')
if (!/add column accepted_at timestamptz;\s*update public\.space_plans set accepted_at = created_at where target_kind = 'feature'/.test(sql)) {
  bad.push('existing Feature requests are not marked accepted in the pass that adds the column')
}
for (const fn of ['can_read_plan_row', 'can_read_plan', 'can_write_plan_host']) {
  const body = sql.split(`create or replace function private.${fn}(`)[1] ?? ''
  if (!/security definer/.test(body.split('$$;')[0] ?? '')) bad.push(`private.${fn} is not a SECURITY DEFINER helper`)
}
if (!/private\.is_space_admin\(p_space_id\)/.test(sql)) bad.push('a Space Admin does not read every project')
if (!/p_visibility = 'team' and private\.can_write_space_content\(p_space_id\)/.test(sql)) bad.push('an Editor does not read Team projects')
if (!/private\.is_space_member\(p_space_id\)[\s\S]{0,200}public\.space_plan_members/.test(sql)) bad.push('a person on a project does not read it')
for (const [table, policy] of [
  ['space_plans', 'space_plans_space_read'],
  ['crm_tasks', 'crm_tasks_space_read'],
  ['space_plan_comments', 'space_plan_comments_read'],
  ['space_plan_activity', 'space_plan_activity_read'],
  ['space_plan_members', 'space_plan_members_read'],
  ['space_calendar_entries', 'space_calendar_entries_space_read'],
]) {
  const body = (sql.split(`create policy ${policy} on public.${table}`)[1] ?? '').split(';')[0]
  if (!/private\.can_read_plan(_row)?\(/.test(body)) bad.push(`${table} does not follow the project's read rule`)
  if (table === 'space_plans' && !/plan_is_shared_with_me\(id\)/.test(body)) bad.push('a co-host Space lost its read')
  if (!/get_my_web_role\(\) in \('admin', 'janitor'\)/.test(body)) bad.push(`network staff lost their read of ${table}`)
}
if (/from public\.space_plans/.test((sql.split('create or replace function private.can_read_plan_row(')[1] ?? '').split('$$;')[0])) {
  bad.push('the row helper selects from space_plans, which an INSERT RETURNING cannot see')
}
if (!/select plan\(34\)/.test(test) || !/the Editor reads only the Team project/.test(test) || !/a Collaborator on no project reads no project/.test(test)) {
  bad.push('no behaviour test proves what each role reads')
}
const plans = (types.split('space_plans: {')[1] ?? '').split('Relationships')[0]
if (!/accepted_at: string \| null/.test(plans) || !/visibility: string/.test(plans)) bad.push('the table types do not know the two new columns')

if (bad.length) {
  console.error(`LIVE-3930 FAIL\n - ${bad.join('\n - ')}`)
  process.exit(1)
}
console.log('LIVE-3930 ok')
