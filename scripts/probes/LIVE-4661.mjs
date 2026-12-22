// LIVE-4661: /codes listed every short link the member had ever sent in outreach as an "entry point".
// The outreach sender mints one ownerless, source-tagged qr_codes row per recipient with created_by = the
// sender; listMyEntryPoints matched created_by alone, so a staff sender's /codes rendered 758 QR codes into
// a 28 MB page that never left its loading state. A created-only code now counts only when untagged.
// Run: node scripts/probes/LIVE-4661.mjs
import fs from 'node:fs'

const src = fs.readFileSync('lib/entry-points/store.ts', 'utf8')
const start = src.indexOf('export async function listMyEntryPoints(')
const body = start < 0 ? '' : src.slice(start, src.indexOf('\n}\n', start))
const bad = []
if (!body) bad.push('listMyEntryPoints is gone from lib/entry-points/store.ts: re-point this probe')
else {
  if (/\.or\(`owner_profile_id\.eq\.\$\{ownerId\},created_by\.eq\.\$\{ownerId\}`\)/.test(body)) bad.push('a code the member only created still counts with no source_tag check, so outreach short links flood /codes')
  if (!/and\(created_by\.eq\.\$\{ownerId\},source_tag\.is\.null\)/.test(body)) bad.push('the created-only branch does not exclude machine-tagged short links (source_tag.is.null)')
}
if (bad.length) {
  console.error('LIVE-4661 FAIL\n - ' + bad.join('\n - '))
  process.exit(1)
}
console.log('LIVE-4661 OK: outreach short links stay out of the entry points list')
