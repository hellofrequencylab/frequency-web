// LIVE-4521: Insights has a Traffic tab and a Members tab, and the seven older places they absorbed redirect.
// Consequence checked: a visitor to ?tab=google, read, growth, engagement, experience or outcomes, or to
// /admin/referrals, lands on Traffic or Members instead of a separate report; Traffic reads GA4 through the
// keyless path and leaves datacenter towns out; Members regroups the old panels on one page.
import { existsSync, readFileSync } from 'node:fs'

const fails = []
const need = (ok, words) => { if (!ok) fails.push(words) }
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')

const page = read('app/(main)/admin/insights/page.tsx')
need(/const TAB_KEYS = \['overview', 'traffic', 'members'/.test(page), 'Insights does not list Overview, Traffic, Members first')
for (const [from, to] of [['google', 'traffic'], ['read', 'members'], ['growth', 'members'], ['engagement', 'members'], ['experience', 'members'], ['outcomes', 'members']]) {
  need(new RegExp(`${from}: '${to}'`).test(page), `?tab=${from} does not redirect to ${to}`)
}
need(/Object\.hasOwn\(MERGED, raw\)\) redirect/.test(page), 'old tab URLs do not redirect')
need(/<TrafficTab \/>/.test(page) && /<MembersTab \/>/.test(page), 'Traffic or Members does not render')
need(!/GoogleGrowthPanel/.test(page), 'the keyed Google tab still renders')

const traffic = read('components/admin/insights/traffic-tab.tsx')
need(/readGaPlaces/.test(traffic) && /readSearchConsole/.test(traffic) && /qr_stats_summary/.test(traffic) && /ReferralsSection/.test(traffic), 'Traffic is missing GA4, Search Console, scans or referrals')
need(/isDatacenterTown/.test(read('lib/metrics/ga.ts')), 'datacenter towns are counted as people')

// The old URL is a next.config redirect, not a route file (HYG-043 keeps static redirect pages out of app/).
need(/source: '\/admin\/referrals', destination: '\/admin\/insights\?tab=traffic'/.test(read('next.config.ts')), '/admin/referrals does not redirect to Traffic')

if (fails.length) {
  console.error('LIVE-4521 not done:\n  ' + fails.join('\n  '))
  process.exit(1)
}
console.log('LIVE-4521: Traffic and Members tabs live, old places redirect')
