// LIVE-4522 (supersedes SCAN-1459's tab list, ADR-2029): Insights is ONE admin link with one tab strip:
// Overview, Traffic, Members, Site health and Email delivery. Host health carries the city table (the old
// Expansion tab and Density by city), Money carries the old Finances tab, Site health carries page speed.
// Fails when a tab leaves the family, a page stops rendering the strip or the Insights title, a moved tab
// stops redirecting, or a leaf is listed twice.
import { existsSync, readFileSync } from 'node:fs'

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const fails = []
const need = (ok, words) => { if (!ok) fails.push(words) }
const studio = read('lib/nav/studio.ts')

const refs = [
  "{ leaf: 'insights', family: 'Insights', tab: 'Overview' }",
  "{ leaf: 'insights-traffic', tabOf: 'insights', tab: 'Traffic' }",
  "{ leaf: 'insights-members', tabOf: 'insights', tab: 'Members' }",
  "{ leaf: 'site-watch', tabOf: 'insights', tab: 'Site health' }",
  "{ leaf: 'marketing-deliverability', tabOf: 'insights', tab: 'Email delivery' }",
]
for (const ref of refs) need(studio.includes(ref), `the admin catalog is missing ${ref}`)
for (const leaf of ['insights', 'insights-traffic', 'insights-members', 'site-watch', 'marketing-deliverability']) {
  need(studio.split(`{ leaf: '${leaf}'`).length === 2, `${leaf} is listed in more than one place`)
}
need(!studio.includes("{ leaf: 'keystone-density'"), 'Density by city is still its own menu link')

for (const [href, page] of [['/admin/insights', 'app/(main)/admin/insights/page.tsx'], ['/admin/site-watch', 'app/(main)/admin/site-watch/page.tsx'], ['/admin/marketing/deliverability', 'app/(main)/admin/marketing/deliverability/page.tsx']]) {
  const src = read(page)
  need(src.includes(`<AdminFamilyTabs page="${href}"`), `${href} does not render the Insights tabs`)
  need(src.includes('title="Insights"'), `${href} is not titled Insights`)
}
const insights = read('app/(main)/admin/insights/page.tsx')
need(!/<UnderlineTabs/.test(insights), 'Insights still draws a second tab strip')
need(/expansion: '\/admin\/hosts'/.test(insights) && /financials: '\/admin\/money'/.test(insights), 'the Expansion or Finances tab does not redirect')
need(/source: '\/admin\/keystone\/density', destination: '\/admin\/hosts'/.test(read('next.config.ts')), '/admin/keystone/density does not redirect to Host health')
need(/<ExpansionTab \/>/.test(read('app/(main)/admin/hosts/page.tsx')), 'Host health does not show the city table')
need(/isJanitor\(webRole\) && <FinancialsTab \/>/.test(read('app/(main)/admin/money/page.tsx')), 'Money does not show the Finances table to janitors')
need(/<ExperienceSpeed \/>/.test(read('app/(main)/admin/site-watch/page.tsx')), 'Site health does not show page speed')
need(/activeHref=\{active\}/.test(read('components/frequency/admin/admin-family-tabs.tsx')), 'the tab strip cannot light a ?tab= tab')

if (fails.length) {
  console.error('LIVE-4522 not done:\n  ' + fails.join('\n  '))
  process.exit(1)
}
console.log('LIVE-4522: Insights is one link with Overview, Traffic, Members, Site health and Email delivery')
