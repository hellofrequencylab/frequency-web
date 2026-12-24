// LIVE-4846: the Plan builder (/build/app-catalog) answered "Private page" to everyone, staff included. The page is
// gated by buildGate('app-catalog'), and the gate locks any slug it cannot find in public.build_items, but no
// migration seeded that slug. Found on the live double check of 2026-12-23.
// This probe holds the consequence: the slug the Plan builder gates on is seeded into build_items, as a page whose
// href is the Plan builder's own path, so Admin and Janitor open it and everyone else still needs an approval.
// Run: node scripts/probes/LIVE-4846.mjs
import fs from 'node:fs'
import path from 'node:path'

const bad = []
const page = fs.readFileSync('app/(marketing)/build/app-catalog/page.tsx', 'utf8')
const slug = page.match(/buildGate\('([a-z0-9-]+)'/)?.[1]
if (!slug) bad.push('the Plan builder page no longer calls buildGate(): re-point this probe')
let seeded = false
for (const f of fs.readdirSync('supabase/migrations').filter((n) => n.endsWith('.sql'))) {
  const sql = fs.readFileSync(path.join('supabase/migrations', f), 'utf8')
  for (const block of sql.split(/insert into public\.build_items/i).slice(1)) {
    const stmt = block.split(/;\s*$/m)[0]
    if (slug && new RegExp(`\\(\\s*'${slug}'\\s*,\\s*'[a-z0-9-]+'\\s*,\\s*'page'[\\s\\S]*'/build/app-catalog'`).test(stmt)) seeded = true
  }
}
if (slug && !seeded) bad.push(`buildGate('${slug}') has no build_items row in any migration, so the Plan builder is locked for everyone`)
if (bad.length) { for (const b of bad) console.error('✗ ' + b); process.exit(1) }
console.log('✓ LIVE-4846: the Plan builder has its Build library entry')
