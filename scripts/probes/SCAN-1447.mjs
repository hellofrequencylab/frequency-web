#!/usr/bin/env node
// SCAN-1447: Market is ONE admin sidebar link with five tabs (Catalog, Orders, Reports, Disputes,
// Reviews). Fails when a Market page leaves the family, stops rendering the tab strip, goes back to its
// own title, or when the Catalog page grows a second set of links to the other four.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(p, 'utf8')
const fails = []
const studio = read('lib/nav/studio.ts')
if (!/\{ leaf: 'marketplace', family: 'Market', tab: 'Catalog' \}/.test(studio)) fails.push('marketplace does not lead the Market family')
for (const [id, tab] of [['orders', 'Orders'], ['reports', 'Reports'], ['disputes', 'Disputes'], ['reviews', 'Reviews']]) {
  if (!studio.includes(`{ leaf: 'marketplace-${id}', tabOf: 'marketplace', tab: '${tab}' }`)) fails.push(`marketplace-${id} is not the ${tab} tab of Market`)
}
for (const sub of ['', '/orders', '/reports', '/disputes', '/reviews']) {
  const src = read(`app/(main)/admin/marketplace${sub}/page.tsx`)
  if (!src.includes(`<AdminFamilyTabs page="/admin/marketplace${sub}" />`)) fails.push(`/admin/marketplace${sub} does not render the Market tabs`)
  if (!src.includes('title="Market"')) fails.push(`/admin/marketplace${sub} is not titled Market`)
}
if (/actions=\{/.test(read('app/(main)/admin/marketplace/page.tsx'))) fails.push('the Catalog page lists the other tabs a second time as header buttons')

if (fails.length) {
  console.error('SCAN-1447 FAIL\n- ' + fails.join('\n- '))
  process.exit(1)
}
console.log('SCAN-1447 ok: Market is one link with five tabs')
