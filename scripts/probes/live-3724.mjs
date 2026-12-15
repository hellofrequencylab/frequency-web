// LIVE-3724: teammate profiles carry notes, visible to the writer's role and every role above it.
// Consequence measured, from the tree:
//   1. a team_notes table, service role only, keeps each note's writer rank;
//   2. reads return only notes written at the viewer's rank or below, with the rank taken from the session;
//   3. the profile page lets an admin add and delete notes, and says who can read them.
import { readFileSync, existsSync } from 'node:fs'

const fail = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : (fail.push(`missing ${p}`), ''))
const sql = read('supabase/migrations/20270349800000_team_notes.sql')
if (!/create table if not exists public\.team_notes/.test(sql) || !/author_rank\s+smallint not null/.test(sql)) fail.push('no team_notes table with a writer rank')
if (!/revoke all on table public\.team_notes from public, anon, authenticated/.test(sql)) fail.push('team_notes is not service role only')
const lib = read('lib/team/notes.ts')
if (!/\.lte\('author_rank', rank\)/.test(lib) || !/export function noteRank/.test(lib)) fail.push('reads are not limited to the viewer rank')
const actions = read('app/(main)/admin/team/actions.ts')
if (!/noteRank\(admin\.webRole\)/.test(actions) || !/requireAdmin\('admin'\)/.test(actions)) fail.push('note writes do not take the rank from the session')
const page = read('app/(main)/admin/team/person/[id]/page.tsx')
if (!/addTeamNoteAction/.test(page) || !/deleteTeamNoteAction/.test(page) || !/every role above it/.test(page)) fail.push('profile lacks notes or does not say who reads them')
if (!/^team_notes$/m.test(read('scripts/rls-deny-all.txt'))) fail.push('team_notes missing from the deny-all list')
if (fail.length) {
  console.error(`LIVE-3724: ${fail.join('; ')}`)
  process.exit(1)
}
console.log('ok: teammate notes are visible to the writer role and above')
