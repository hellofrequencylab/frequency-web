// LIVE-3748: the tables behind the COO tools exist as migrations, locked to the service role.
// Consequence measured, from the tree: each of the seven ops_ tables is created by a migration that turns
// row level security on, is typed in lib/database.types.ts, and is listed as deny-all.
import { readFileSync, readdirSync, existsSync } from 'node:fs'

const fail = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : (fail.push(`missing ${p}`), ''))
const dir = 'supabase/migrations'
const sql = readdirSync(dir).filter((f) => /_ops_(checkins|budget|grant_details|decisions_vendors)\.sql$/.test(f)).map((f) => read(`${dir}/${f}`)).join('\n')
const types = read('lib/database.types.ts')
const deny = read('scripts/rls-deny-all.txt')
for (const t of ['ops_checkins', 'ops_checkin_items', 'ops_budget_months', 'ops_budget_entries', 'ops_grant_details', 'ops_decisions', 'ops_vendors']) {
  if (!new RegExp(`create table if not exists public\\.${t}\\b`, 'i').test(sql)) fail.push(`no migration creates ${t}`)
  if (!new RegExp(`alter table public\\.${t} enable row level security`, 'i').test(sql)) fail.push(`${t} has no row level security`)
  if (!new RegExp(`\\b${t}: \\{`).test(types)) fail.push(`${t} is not typed`)
  if (!new RegExp(`^${t}\\b`, 'm').test(deny)) fail.push(`${t} is not on the deny-all list`)
}
if (fail.length) {
  console.error(`LIVE-3748: ${fail.join('; ')}`)
  process.exit(1)
}
console.log('ok: the seven COO tables are migrations with row level security on, typed and deny-all')
