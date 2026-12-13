// LIVE-3710: the team profile. Consequence measured, from the tree:
//   1. team_profiles exists, is service role only (RLS on, anon and authenticated revoked) and holds no birth data;
//   2. /team writes only the caller's own answers (profile id from the session, team tag required);
//   3. answers are sanitized on every write, and the chart half never reads Venus or Mars;
//   4. /team and /admin/team both render the profile.
import { readFileSync, existsSync } from 'node:fs'

const fail = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : (fail.push(`missing ${p}`), ''))
const sql = read('supabase/migrations/20270349520000_team_profiles.sql')
if (!/create table if not exists public\.team_profiles/.test(sql)) fail.push('no table team_profiles')
if (!/alter table public\.team_profiles enable row level security/.test(sql)) fail.push('team_profiles without RLS')
if (!/revoke all on table public\.team_profiles from public, anon, authenticated/.test(sql)) fail.push('team_profiles not revoked')
if (/birth_(date|time|place)|natal/.test(sql.replace(/^--.*$/gm, ''))) fail.push('birth data in team_profiles')
const actions = read('app/(main)/team/actions.ts')
if (!/requireProfileId\(\)/.test(actions) || !/isOnTeam\(profileId\)/.test(actions)) fail.push('/team action not gated on session + team tag')
if (/formData\.get\('profile/.test(actions)) fail.push('/team action takes a profile id from the form')
if (!/sanitizeAnswers\(raw\)/.test(read('lib/team/profile.ts'))) fail.push('answers saved unsanitized')
const core = read('lib/team/profile-core.ts')
for (const k of ['export function askHint', 'export function sanitizeAnswers', 'export function dateChartReading']) if (!core.includes(k)) fail.push(`core lacks ${k}`)
const bodies = core.match(/const WORK_BODIES[\s\S]*?\n\]/)?.[0] ?? ''
if (!bodies || /'venus'|'mars'/.test(bodies)) fail.push('team chart reads Venus or Mars')
if (!/saveTeamProfileAction/.test(read('app/(main)/team/page.tsx'))) fail.push('/team has no profile form')
if (!/TeamProfileStrip/.test(read('app/(main)/admin/team/page.tsx'))) fail.push('/admin/team does not show profiles')
if (fail.length) {
  console.error(`LIVE-3710: ${fail.join('; ')}`)
  process.exit(1)
}
console.log('ok: team profile at /team and /admin/team, service role table behind the session')
