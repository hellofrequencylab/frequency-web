#!/usr/bin/env node
// SCAN-1459: the analytics pages are ONE Insights link. Market read, Email analytics, Deliverability
// and Density by city are tabs beside the Insights overview, not links spread over Growth and Vera AI.
// Fails when a page leaves the family, when one of the five pages stops rendering the tab strip or the
// shared Insights title, or when one is listed a second time.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(p, 'utf8')
const fails = []
const studio = read('lib/nav/studio.ts')
const refs = [
  "{ leaf: 'insights', family: 'Insights', tab: 'Overview' }",
  "{ leaf: 'marketing-market-read', tabOf: 'insights', tab: 'Market read' }",
  "{ leaf: 'marketing-analytics', tabOf: 'insights', tab: 'Email' }",
  "{ leaf: 'marketing-deliverability', tabOf: 'insights', tab: 'Deliverability' }",
  "{ leaf: 'keystone-density', tabOf: 'insights', tab: 'Density' }",
]
for (const ref of refs) if (!studio.includes(ref)) fails.push(`the admin catalog is missing ${ref}`)
for (const leaf of ['marketing-market-read', 'marketing-analytics', 'marketing-deliverability', 'keystone-density']) {
  if (studio.split(`{ leaf: '${leaf}'`).length !== 2) fails.push(`${leaf} is listed in more than one place`)
}
const pages = ['/admin/insights', '/admin/marketing/market-read', '/admin/marketing/analytics', '/admin/marketing/deliverability', '/admin/keystone/density']
for (const href of pages) {
  const src = read(`app/(main)${href}/page.tsx`)
  if (!src.includes(`<AdminFamilyTabs page="${href}" />`)) fails.push(`${href} does not render its tabs`)
  if (!src.includes('title="Insights"')) fails.push(`${href} is not titled Insights`)
}

if (fails.length) {
  console.error('SCAN-1459 FAIL\n- ' + fails.join('\n- '))
  process.exit(1)
}
console.log('SCAN-1459 ok: the analytics pages are one Insights link')
