// LIVE-2638 v2 (2026-12-27): the same readers minus lib/digest.ts, which EMAIL-171 deleted with the Sunday digest.
// LIVE-2638 (owner, 2026-12-01): demo content is removed from Frequency. This row is the first half of the
// is_demo reads: the actions, crons, digests, discovery and analytics reads that filtered demo rows (or
// refused demo profiles) no longer name the demo column, so nothing stands in the way of dropping it.
import { readFileSync } from 'node:fs'

const FILES = [
  'app/(main)/admin/events/posted-actions.ts',
  'app/(main)/channels/[id]/manage/load.ts',
  'app/(main)/channels/actions.ts',
  'app/(main)/circles/builder-actions.ts',
  'app/(main)/connections/actions.ts',
  'app/(main)/crew/store/actions.ts',
  'app/(main)/nearby/actions.ts',
  'app/api/webhooks/flowweb-outcomes/route.ts',
  'app/llms.txt/route.ts',
  'app/onboarding/vera-actions.ts',
  'components/frequency/admin/pages/standing/standing-reads.ts',
  'components/sidebar/rail-panels.tsx',
  'lib/ai/vera/read-tools.ts',
  'lib/analytics/outcomes.ts',
  'lib/channels/programs.ts',
  'lib/collective/network-report.ts',
  'lib/devices/tag-targets.ts',
  'lib/events/series-seo.ts',
  'lib/messages/dm-notify.ts',
  'lib/onboarding/region-metrics-load.ts',
  'lib/people-suggestions.ts',
  'lib/spaces/discovery.ts',
  'lib/spaces/invites.ts',
  'lib/studio/campaigns.ts',
  'lib/studio/site-actions.ts',
  'lib/this-week-reads.ts',
  'lib/traits/segments.ts',
]
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')
const left = FILES.filter((f) => /\bis_demo\b|\bhideDemo\b|\bisDemo\b/.test(strip(readFileSync(f, 'utf8'))))
if (left.length) {
  console.error('still reading demo content: ' + left.join(', '))
  process.exit(1)
}
console.log('LIVE-2638: ' + FILES.length + ' readers no longer name is_demo')
