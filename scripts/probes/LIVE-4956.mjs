// LIVE-4956: business pages sit on the Spaces wing. Fails while /for, /vs or the builders (ACTION_PAGE) resolve to the
// People side in the public site's page table (website-strategy.md: "Two wings, never mixed").
import { readFileSync } from 'node:fs'
const src = readFileSync('lib/frequency/site-pages.ts', 'utf8')
const bad = []
if (!/const SPACES_WING: SitePageState = \{[^}]*side: 'e'[^}]*\}/.test(src)) bad.push('no Spaces wing row')
if (!/const ACTION_PAGE: SitePageState = \{ \.\.\.SPACES_WING/.test(src)) bad.push('the builders are not on the Spaces wing')
const doors = src.match(/const SPACES_WING_DOORS = \[([^\]]*)\]/)?.[1] ?? ''
for (const route of ['/for', '/vs']) if (!doors.includes(`'${route}'`)) bad.push(`${route} is not on the Spaces wing`)
if (!/for \(const route of SPACES_WING_DOORS\) SITE_PAGES\[route\] = \{ \.\.\.SITE_PAGES\[route\], \.\.\.SPACES_WING, cta: SITE_PAGES\[route\]\.cta \}/.test(src)) bad.push('the wing doors are not given the Spaces wing')
if (!/'\/courses': SPACES_WING/.test(src) || !/'\/launch-school': SPACES_WING/.test(src)) bad.push('the host courses are not on the Spaces wing')
if (bad.length) {
  console.error('LIVE-4956: ' + bad.join(' | '))
  process.exit(1)
}
console.log('LIVE-4956: business pages sit on the Spaces wing')
