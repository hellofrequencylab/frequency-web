// EMAIL-178: Space Results must count mail that went out through the platform path (email_events), and lead with
// outcomes, with delivery folded under Delivery details and times in the viewer's zone.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []
const core = read('lib/spaces/platform-ledger-core.ts')
const a = read('lib/spaces/email-analytics.ts')
const page = read('app/(main)/spaces/[slug]/settings/email/page.tsx')
const sends = read('components/spaces/email/recent-sends.tsx')
if (!/export function foldPlatformEvents/.test(core) || !/export function platformStatusByRecipient/.test(core)) bad.push('no platform ledger fold')
if (!/from\('email_events'\)/.test(a) || !/eq\('space_id', spaceId\)/.test(a.slice(a.indexOf('async function platformFold')))) bad.push('stats never read the platform ledger for this Space')
if (!/withPlatformClicks\(/.test(a)) bad.push('clicks ignore the platform ledger')
if (!/platformLanding\(/.test(a)) bad.push('recent sends stay Queued')
const results = page.slice(page.indexOf("view === 'results'"), page.indexOf("view === 'audiences'"))
if (!/<details[^>]*>[\s\S]*Delivery details[\s\S]*<AnalyticsPanel[\s\S]*<\/details>/.test(results)) bad.push('delivery is not folded under Delivery details')
if (!/<LocalTime iso=\{s\.createdAt\}/.test(sends)) bad.push('recent sends show server time')
if (bad.length) {
  console.error('EMAIL-178: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-178: Results count platform sends and lead with outcomes')
