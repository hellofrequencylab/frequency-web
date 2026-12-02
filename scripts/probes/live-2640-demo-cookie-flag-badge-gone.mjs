// LIVE-2640 (owner, 2026-12-01): demo content is removed from Frequency. This row is the last code half:
// the viewer cookie (fq_hide_demo), the demo_mode flag reader, the Demo badge and the practices, listings,
// marketplace and feed reads are gone, so no source in app, lib or components names demo content any more.
import { existsSync, readFileSync } from 'node:fs'

const fail = (m) => { console.error(m); process.exit(1) }
for (const p of ['lib/demo-preference.ts', 'components/ui/demo-badge.tsx']) if (existsSync(p)) fail(p + ' is still in the tree')
const FILES = [
  'lib/practices.ts',
  'app/discover/practices/pillar/[slug]/page.tsx',
  'components/widgets/practices/practices-library.tsx',
  'components/widgets/practices/practices-stats.tsx',
  'components/practices/used-in-section.tsx',
  'lib/listings/housing.ts',
  'lib/listings/index.ts',
  'lib/listings/types.ts',
  'lib/feed/frequency-home.ts',
  'lib/marketplace.ts',
  'components/feed/post-card.tsx',
  'components/feed/feed-list.tsx',
  'components/frequency/members/feed/posts.tsx',
  'components/frequency/members/circle/circle-feed.tsx',
  'components/feed/profile-feed.tsx',
  'components/feed/profile-posts.tsx',
  'lib/feed/feed-page.ts',
  'lib/journey-plans.ts',
  'lib/platform-flags.ts',
  'lib/cross-request-cache.ts',
  'lib/core/anonymous-render.ts',
]
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')
const left = FILES.filter((f) => /\bis_demo\b|\bhideDemo\b|\bisDemo\b|\bDemoBadge\b|\bviewerHidesDemo\b|\bdemoModeEnabled\b|\bdemoContentExists\b|fq_hide_demo|'demo_mode'/.test(strip(readFileSync(f, 'utf8'))))
if (left.length) fail('still reading demo content: ' + left.join(', '))
console.log('LIVE-2640: the cookie, flag and badge are gone and ' + FILES.length + ' readers no longer name demo content')
