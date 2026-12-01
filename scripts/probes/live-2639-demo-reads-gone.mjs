// LIVE-2639 (owner, 2026-12-01): demo content is removed from Frequency. This row is the events, circles,
// map, directory and search half of the is_demo reads: none of these readers filters, selects or badges a
// demo row any more, so nothing stands in the way of dropping the column.
import { readFileSync } from 'node:fs'

const FILES = [
  'app/(main)/events/index-data.ts',
  'lib/events/calendar-repeats.ts',
  'lib/events/store.ts',
  'components/widgets/space-profile/events.tsx',
  'lib/spaces/content-data.ts',
  'components/sidebar/space-rail-panels.tsx',
  'lib/nearby/map-pins.ts',
  'lib/circles/detail-types.ts',
  'lib/circles/index-data.ts',
  'lib/circles/store.ts',
  'components/circles/circle-card.tsx',
  'lib/feed/circles-to-explore.ts',
  'components/events/event-card.tsx',
  'lib/collective/partners-store.ts',
  'app/(main)/circles/remix-actions.ts',
  'lib/connections/directory-page.ts',
  'app/(main)/network/page.tsx',
  'app/(main)/nearby/page.tsx',
  'components/cards/person-card.tsx',
  'components/people/contact-card.tsx',
  'app/(main)/spaces/[slug]/settings/members/members-body.tsx',
  'components/spaces/roster-manager.tsx',
  'app/(main)/people/[handle]/page.tsx',
  'app/(main)/search/search-data.ts',
  'components/search/search-overlay.tsx',
]
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')
const left = FILES.filter((f) => /\bis_demo\b|\bhideDemo\b|\bisDemo\b|\bDemoBadge\b|\bviewerHidesDemo\b|\bdemoModeEnabled\b/.test(strip(readFileSync(f, 'utf8'))))
if (left.length) {
  console.error('still reading demo content: ' + left.join(', '))
  process.exit(1)
}
console.log('LIVE-2639: ' + FILES.length + ' readers no longer name demo content')
