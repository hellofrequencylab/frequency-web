// LIVE-2641 (owner, 2026-12-01): demo content is removed from Frequency. Before the SQL drops the is_demo
// columns, the last code that names one stops: commerce products and the ticket projection, the sitemap's
// store filter, the recurrence copy list and its repair script, the prove-it query, the coordinate
// backfill and the seed generators. After this, no runtime source in app, lib or components and no
// operator script reads the column, so the drop cannot break a page or a run.
import { readFileSync } from 'node:fs'

const FILES = [
  'lib/commerce/products.ts',
  'lib/commerce/ticket-projection.ts',
  'lib/commerce/types.ts',
  'app/sitemap.ts',
  'lib/event-recurrence.ts',
  'scripts/adr-884-backfill-recurrence-drift.sql',
  'scripts/maintenance/prove-it.mjs',
  'scripts/backfill-event-coords.mts',
  'scripts/seed-frequency-hq-circles.mts',
  'scripts/seed-the-group.mts',
  'scripts/seed-the-group.sql',
]
const code = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1').replace(/^\s*--.*$/gm, '')
const left = FILES.filter((f) => /\bis_demo\b|\bisDemo\b/.test(code(readFileSync(f, 'utf8'))))
if (left.length) {
  console.error('still reading is_demo: ' + left.join(', '))
  process.exit(1)
}
console.log('LIVE-2641: ' + FILES.length + ' sources no longer read is_demo')
