// SCAN-1558: a retired Space Circle's old URL must 308 to an INDEXABLE page (the Space profile), never
// to a tab that SCAN-1271 can mark noindex. Fails while the forward targets /spaces/<slug>/<tab>.
import { readFileSync } from 'node:fs'

const fail = (m) => { console.error(`SCAN-1558 FAIL: ${m}`); process.exit(1) }
const src = readFileSync('lib/circles/retired-space-circle.ts', 'utf8')
const returns = [...src.matchAll(/return `([^`]*)`/g)].map((m) => m[1])
if (returns.length === 0) fail('retiredSpaceCircleHome returns no path')
for (const r of returns) {
  if (r !== '/spaces/${space.slug}') fail(`a retired Space Circle forwards to ${r}, not the Space profile`)
}
const gated = readFileSync('lib/spaces/profile-metadata.ts', 'utf8')
if (!/SITEMAP_GATED_SEGMENTS/.test(gated)) fail('the empty-tab noindex rule moved; re-check where the forward lands')
for (const f of ['app/discover/circles/[id]/page.tsx', 'app/(main)/circles/[slug]/(circle)/layout.tsx']) {
  const s = readFileSync(f, 'utf8')
  if (!/retiredSpaceCircleHome\(/.test(s) || !/permanentRedirect\(home\)/.test(s)) fail(`${f} no longer 308s a retired Space Circle`)
}
console.log('SCAN-1558 ok: retired Space Circle URLs 308 to the indexable Space profile on both Circle routes')
