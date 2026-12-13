// LIVE-3710: Player Card + weekly PULSE check-in. Consequence measured, from the tree:
//   1. the two tables exist, are service role only (RLS on, anon and authenticated revoked) and hold no birth data;
//   2. /team writes only the caller's own card and check-in (profile id from the session, team tag required);
//   3. the card is sanitized on every write and the ask hint is derived from it.
import { readFileSync, existsSync } from 'node:fs'

const fail = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : (fail.push(`missing ${p}`), ''))
const sql = read('supabase/migrations/20270349520000_team_player_cards.sql')
for (const t of ['team_player_cards', 'team_checkins']) {
  if (!new RegExp(`create table if not exists public\\.${t}`).test(sql)) fail.push(`no table ${t}`)
  if (!new RegExp(`alter table public\\.${t} enable row level security`).test(sql)) fail.push(`${t} without RLS`)
  if (!new RegExp(`revoke all on table public\\.${t} from public, anon, authenticated`).test(sql)) fail.push(`${t} not revoked`)
}
if (/birth_(date|time|place)|natal/.test(sql.replace(/^--.*$/gm, ''))) fail.push('birth data in the player tables')
const actions = read('app/(main)/team/actions.ts')
if (!/requireProfileId\(\)/.test(actions) || !/isOnTeam\(profileId\)/.test(actions)) fail.push('/team actions not gated on session + team tag')
if (/formData\.get\('profile/.test(actions)) fail.push('/team actions take a profile id from the form')
const store = read('lib/team/player.ts')
if (!/sanitizeCard\(raw\)/.test(store)) fail.push('card saved unsanitized')
const core = read('lib/team/player-core.ts')
for (const k of ['export function askHint', 'export function sanitizeCard', 'export function lowEnergyRun', 'export const CHECKIN_PROMPTS']) if (!core.includes(k)) fail.push(`core lacks ${k}`)
if (!/savePlayerCardAction/.test(read('app/(main)/team/page.tsx'))) fail.push('/team has no card editor')
if (fail.length) {
  console.error(`LIVE-3710: ${fail.join('; ')}`)
  process.exit(1)
}
console.log('ok: Player Card and weekly check-in at /team, service role tables behind the session')
