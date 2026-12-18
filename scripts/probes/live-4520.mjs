// LIVE-4520: /admin/insights opens on one dashboard that answers "how was this week": the five scoreboard
// numbers from lib/metrics, one funnel, where people came from, what needs attention and the latest activity.
// Consequence checked: the bare Insights route renders the Overview (not the old Read), the dashboard reads
// only the shared metric readers, and GA4 is read the way that works in production (Site Watch's sign-in).
import { existsSync, readFileSync } from 'node:fs'

const fails = []
const need = (ok, words) => { if (!ok) fails.push(words) }
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')

const page = read('app/(main)/admin/insights/page.tsx')
need(/: 'overview'\s*$/m.test(page) || /valid \? \(raw as TabKey\) : 'overview'/.test(page), 'the bare Insights route does not fall back to the Overview')
need(/t === 'overview' \? '\/admin\/insights'/.test(page), 'the Overview is not the bare /admin/insights link')
need(/<OverviewTab \/>/.test(page), 'the Overview tab is not rendered')

const tab = read('components/admin/insights/overview-tab.tsx')
need(/loadScoreboard\(\)/.test(tab), 'the dashboard does not read the shared scoreboard')
need(/readFunnel\(\)/.test(tab) && /readJoinSources\(/.test(tab), 'the dashboard has no funnel or join sources')
need(/readSiteWatch\(\)/.test(tab) && /loadActivityFeed\(/.test(tab), 'the dashboard has no attention or latest block')
need(!/from\('(profiles|event_rsvps)'\)/.test(tab), 'the dashboard queries a scoreboard table itself')

const ga = read('lib/metrics/ga.ts')
need(/runGaReportBodies/.test(ga), 'GA4 is not read through the production (Site Watch) sign-in')
need(/readGaTraffic/.test(read('lib/metrics/scoreboard.ts')), 'Real visitors does not use the working GA4 reader')

const funnel = read('lib/metrics/funnel.ts')
for (const step of ['visited', 'joined', 'first_step', 'came_back', 'paid']) need(funnel.includes(`key: '${step}'`), `the funnel has no ${step} step`)

if (fails.length) {
  console.error('LIVE-4520 not done:\n  ' + fails.join('\n  '))
  process.exit(1)
}
console.log('LIVE-4520: Insights opens on the one-screen dashboard')
