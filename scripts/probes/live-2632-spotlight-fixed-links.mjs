// LIVE-2632: a Space's themed Spotlight never links to the root site. Kit layouts drew Book, Services, Shop and
// Membership buttons as bare /book, /services, /shop, /membership; on frequencylocal.com/spaces/<slug>/spotlight those
// are the root site's 404. Passes when no Spotlight kit layout carries one of those bare paths and the Space overlays
// fill the pages the layouts read instead. Fails on 2026-11-30 main.
import { readdirSync, readFileSync } from 'node:fs'

const bad = []
for (const f of readdirSync('components/spotlight').filter((n) => n.endsWith('-kit-layouts.tsx'))) {
  const src = readFileSync(`components/spotlight/${f}`, 'utf8')
  const hit = src.match(/href=["'](\/(?:book|services|shop|membership))["']/)
  if (hit) bad.push(`${f} links to ${hit[1]}`)
}
const overlay = readFileSync('lib/spotlight/space-kit-page.ts', 'utf8')
if (!/pages: Object\.fromEntries\(\s*SPOTLIGHT_FIXED_PATHS/.test(overlay)) bad.push('overlaySpaceOnKit does not point the fixed buttons at the Space')
for (const f of ['lib/spotlight/cyberwitch-space-page.ts', 'lib/spotlight/mindless-space-page.ts']) {
  if (!/pages: Object\.fromEntries\(SPOTLIGHT_FIXED_PATHS/.test(readFileSync(f, 'utf8'))) bad.push(`${f} does not point the fixed buttons at the Space`)
}
if (bad.length) {
  console.error('LIVE-2632: ' + bad.join('; '))
  process.exit(1)
}
console.log('LIVE-2632: every Spotlight kit button leads to a page on the Space')
