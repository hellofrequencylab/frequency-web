#!/usr/bin/env node
// LIVE-1020 (ADR-1843): the Circles index is shelves by who runs them, community before business,
// with a near-you shelf and a section index. SCAN-1582 (owner 2026-12-09) took the featured Business
// strip off the page and turned the Starter shelf into an ideas row, so those two pins are reversed.
import { readFileSync, existsSync } from 'node:fs'

const r = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []
const body = r('components/frequency/members/circles/circles-body.tsx')
for (const id of ['near-you', 'ideas', 'gathering', 'frequency', 'community', 'business']) {
  if (!body.includes(`id="${id}"`)) bad.push(`no ${id} shelf`)
}
if (body.indexOf('id="community"') > body.indexOf('id="business"')) bad.push('business circles sit above community circles')
if (body.indexOf('id="community"') > body.indexOf('id="frequency"')) bad.push('Frequency circles sit above community circles')
if (!/FREQUENCY_PRIMARY_SLUGS/.test(r('lib/circles/kind.ts'))) bad.push('primary circles are not an explicit list')
if (!/fqPlaceholderArt\(c\.slug\)/.test(body)) bad.push('a circle with no image has no art fallback')
if (!/<ShelfIndex/.test(body)) bad.push('no section index')
if (/<FeaturedBusinessStrip/.test(body)) bad.push('the featured Business strip is back on the Circles index')
if (/Popular/.test(body)) bad.push('a shelf is labeled Popular')
if (!/export function circleKind/.test(r('lib/circles/kind.ts'))) bad.push('no circleKind classifier')
if (!/circleKind\(/.test(r('lib/circles/index-data.ts'))) bad.push('cards carry no kind')
if (bad.length) {
  console.error('LIVE-1020: ' + bad.join('; '))
  process.exit(1)
}
