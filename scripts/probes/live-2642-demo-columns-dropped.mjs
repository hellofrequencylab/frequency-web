// LIVE-2642 (owner, 2026-12-01): the demo rows, the demo_mode flag and the is_demo columns are gone from
// the database. Measured on the generated types (lib/database.types.ts is regenerated from production
// after the migration is applied): no public table, view or function result carries is_demo any more,
// and the migration that dropped them is in the tree.
import { existsSync, readFileSync } from 'node:fs'

const fail = (m) => { console.error(m); process.exit(1) }
const MIG = 'supabase/migrations/20270347200000_demo_content_removed.sql'
if (!existsSync(MIG)) fail(MIG + ' is missing')
const sql = readFileSync(MIG, 'utf8')
for (const t of ['circles', 'commerce_products', 'events', 'hubs', 'listings', 'market_listings', 'posts', 'practices', 'profiles', 'quests']) {
  if (!new RegExp(`alter table public\\.${t}\\s+drop column if exists is_demo;`).test(sql)) fail(`the migration does not drop ${t}.is_demo`)
}
const types = readFileSync('lib/database.types.ts', 'utf8')
const n = (types.match(/\bis_demo\b/g) ?? []).length
if (n) fail(`lib/database.types.ts still carries is_demo ${n} times, so production (or the generated types) still has the column`)
console.log('LIVE-2642: is_demo is gone from the database types and the migration that dropped it is in the tree')
