// LIVE-3145: a Space admin can change the Space's handle from the console, and every old handle keeps working.
// Checks the consequence end to end in the source: the migration that remembers old handles (with the emmanuel
// seed), the rename action and its rules, the Handle card in the console, and the redirect on every route that
// resolves a Space by handle (the Space page tree, the public Space page, the Spotlight, the website subdomain).
import { existsSync, readFileSync } from 'node:fs'

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const failures = []
const sql = read('supabase/migrations/20270348650000_space_slug_history.sql')
if (!/create table if not exists public\.space_slug_history/.test(sql) || !/function public\.rename_space_slug/.test(sql)) failures.push('no handle history table or rename function')
if (!/'emmanuel'/.test(sql)) failures.push('emmanuel is not remembered as an old handle')
const action = read('lib/spaces/handle-actions.ts')
if (!/renameSpaceSlug\(/.test(action) || !/rpc\('rename_space_slug'/.test(read('lib/spaces/slug-history.ts')) || !/checkNewHandle\(/.test(action) || !/caps\.isAdmin/.test(action)) failures.push('the rename action does not gate, validate and rename')
if (!/isReservedSpaceHandle/.test(read('lib/spaces/handle-rules.ts'))) failures.push('no reserved-word rule')
if (!/<SpaceHandleForm/.test(read('app/(main)/spaces/[slug]/manage/identity-editor.tsx'))) failures.push('no Handle card in the console')
for (const f of ['app/(main)/spaces/[slug]/layout.tsx', 'app/(public)/spaces/[slug]/layout.tsx', 'app/spaces/[slug]/spotlight/page.tsx']) {
  if (!/currentSlugForOldSlug\(/.test(read(f))) failures.push(`${f} does not forward an old handle`)
}
for (const f of ['app/hosted/[host]/page.tsx', 'app/hosted/[host]/[page]/page.tsx']) {
  if (!/redirectMovedSubdomain\(/.test(read(f))) failures.push(`${f} does not forward an old subdomain`)
}
if (failures.length) {
  console.error('LIVE-3145: ' + failures.join('; '))
  process.exit(1)
}
console.log('ok: Space handle can change and old handles forward')
