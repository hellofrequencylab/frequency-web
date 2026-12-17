// SCAN-1642. Consequence: every theme page the shared /themes/[theme] template renders is in the sitemap, so a theme
// released with a page (Craftsman, Co-Work, Celestial, Alloy, Boutique, ...) is advertised to search engines the same day.
// Before, app/sitemap.ts carried a hand-written list and three live theme pages were in no sitemap.
import { readFileSync } from 'node:fs'

const read = (f) => readFileSync(f, 'utf8')
const bad = []
const sitemap = read('app/sitemap.ts')
if (!/themeKitTemplateSlugs\(\)/.test(sitemap)) bad.push('app/sitemap.ts does not list the template theme pages from lib/themes/kit-pages.ts')
// The route's own-page exclusions and the list the sitemap reads must name the same themes.
const route = read('app/(marketing)/themes/[theme]/page.tsx')
const params = route.slice(route.indexOf('generateStaticParams'), route.indexOf('generateStaticParams') + 600)
const skipped = new Set([...params.matchAll(/id !== '([a-z-]+)'/g)].map((m) => m[1]))
const lib = read('lib/themes/kit-pages.ts')
const own = new Set([...(lib.match(/OWN_ROUTE_IDS[^\n]*new Set\(\[([^\]]*)\]/)?.[1] ?? '').matchAll(/'([a-z-]+)'/g)].map((m) => m[1]))
if (!own.size) bad.push('lib/themes/kit-pages.ts has no OWN_ROUTE_IDS')
for (const id of skipped) if (!own.has(id)) bad.push(`/themes/[theme] skips ${id} but the sitemap list does not`)
for (const id of own) if (!skipped.has(id)) bad.push(`the sitemap list skips ${id} but /themes/[theme] renders it`)
if (bad.length) {
  console.error('SCAN-1642 FAIL\n  ' + bad.join('\n  '))
  process.exit(1)
}
console.log('SCAN-1642 ok: the sitemap lists every /themes/[theme] page from the route\'s own list')
