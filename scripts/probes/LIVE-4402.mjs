// LIVE-4402: the Birth Chart Resonance schema and the Team's weekly check-in (owner 2026-12-17). Fails when the
// migration loses the check-in table, its service-role lock or the two member switches (both off by default),
// when the check-in store stops taking the caller's own id, when /team or the admin pages stop drawing it, or
// when the help stops explaining it.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const bad = []

const sql = read('supabase/migrations/20270350200000_birth_chart_resonance.sql')
for (const n of ['create table if not exists public.team_checkins', 'check (energy between 1 and 5)', 'primary key (profile_id, week_start)', 'alter table public.team_checkins enable row level security', 'revoke all on table public.team_checkins from public, anon, authenticated', 'chart_resonance_opt_in boolean not null default false', 'chart_public boolean not null default false']) {
  if (!sql.includes(n)) bad.push(`the migration lost: ${n}`)
}
if (!read('scripts/rls-deny-all.txt').includes('\nteam_checkins\n')) bad.push('team_checkins is not on the deny-all list')

const store = read('lib/team/checkins.ts')
if (!store.startsWith("import 'server-only'")) bad.push('the check-in store is not server-only')
if (!store.includes('onConflict: \'profile_id,week_start\'')) bad.push('a second save no longer replaces the week')
const action = read('app/(main)/team/checkin-actions.ts')
if (!action.includes('const profileId = await requireProfileId()') || !action.includes('isOnTeam(profileId)')) bad.push('the check-in save is not gated to the caller on the Team')
if (!read('lib/team/team-rhythm.ts').includes('export function checkInPrompt(')) bad.push('the questions are no longer tuned')

if (!read('app/(main)/team/page.tsx').includes('<WeeklyCheckIn ')) bad.push('/team lost the check-in')
const team = read('app/(main)/admin/team/page.tsx')
if (!team.includes('checkInNeeds(board.cards, checkIns)') || !team.includes('data-team-checkins')) bad.push('the Team page lost the check-ins')
if (!read('app/(main)/admin/team/person/[id]/page.tsx').includes('data-team-person-checkins')) bad.push('the teammate page lost their check-ins')
if (!read('content/help/leading/your-team-profile.md').includes("## Your weekly check-in")) bad.push('help lost the check-in')

if (bad.length) {
  console.error('LIVE-4402 FAIL\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log('LIVE-4402 PASS')
