// LIVE-4648: every event's admin edit page (/admin/events/<id>) answered "That admin page isn't here". Its read
// embedded the event's circle through `circles!scope_id`, but events.scope_id has no foreign key (only the typed
// scope_circle_id does, events_scope_circle_id_fkey), so PostgREST refused the whole select, the page read null and
// called notFound() for every event. Found on the signed-in production pass of 2026-12-22 (SCAN-1032).
// This probe holds the consequence: each `<table>!<column>` hint in the page's events read names a column that has
// a foreign key to that table in lib/database.types.ts.
// Run: node scripts/probes/LIVE-4648.mjs
import fs from 'node:fs'

const page = fs.readFileSync('app/(main)/admin/events/[id]/page.tsx', 'utf8')
const types = fs.readFileSync('lib/database.types.ts', 'utf8')
const bad = []
const start = types.indexOf('\n      events: {')
const rels = start < 0 ? '' : types.slice(types.indexOf('Relationships: [', start), types.indexOf('\n        ]', types.indexOf('Relationships: [', start)))
if (!rels) bad.push('lib/database.types.ts has no events Relationships block: re-point this probe')
const fks = [...rels.matchAll(/columns: \["([a-z_]+)"\][\s\S]*?referencedRelation: "([a-z_]+)"/g)].map((m) => `${m[2]}!${m[1]}`)
const read = page.match(/\.from\('events'\)\s*\.select\(\s*`([\s\S]*?)`/)
if (!read) bad.push("the admin event page no longer reads `.from('events').select(`...`)`: re-point this probe")
else {
  const hints = [...read[1].matchAll(/([a-z_]+)!([a-z_]+)/g)].map((m) => `${m[1]}!${m[2]}`)
  if (!hints.length) bad.push('the admin event read has no embed hints: re-point this probe')
  for (const h of hints) if (!fks.includes(h)) bad.push(`the admin event read embeds ${h}, but events has no foreign key on that column to that table, so every event's edit page reads null and 404s`)
}
if (bad.length) { for (const b of bad) console.error('✗ ' + b); process.exit(1) }
console.log("✓ LIVE-4648: the admin event page's embeds all follow real foreign keys")
