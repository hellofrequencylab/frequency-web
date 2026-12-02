#!/usr/bin/env node
// SCAN-1446: the three seeders are ONE admin sidebar link (Seeders) with a tab strip on each page. Fails
// when the family loses a member, when a seeder page stops rendering the strip or goes back to its own
// title, or when the sidebar stops folding tab families.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(p, 'utf8')
const fails = []
const studio = read('lib/nav/studio.ts')
const want = [
  [/\{ leaf: 'business-seeder', family: 'Seeders', tab: 'Businesses' \}/, 'business-seeder does not lead the Seeders family'],
  [/\{ leaf: 'listing-seeder', tabOf: 'business-seeder', tab: 'Listings' \}/, 'listing-seeder is not a Seeders tab'],
  [/\{ leaf: 'event-seeder', tabOf: 'business-seeder', tab: 'Events' \}/, 'event-seeder is not a Seeders tab'],
]
for (const [re, why] of want) if (!re.test(studio)) fails.push(why)
for (const id of ['business-seeder', 'listing-seeder', 'event-seeder']) {
  const src = read(`app/(main)/admin/${id}/page.tsx`)
  if (!src.includes(`<AdminFamilyTabs page="/admin/${id}" />`)) fails.push(`/admin/${id} does not render the Seeders tabs`)
  if (!src.includes('title="Seeders"')) fails.push(`/admin/${id} is not titled Seeders`)
}
if (!/children: foldTabFamilies\(/.test(read('components/frequency/admin/admin-console.tsx'))) fails.push('the admin sidebar does not fold tab families')
if (!/canSeeAdminSection\(/.test(read('components/frequency/admin/admin-family-tabs.tsx'))) fails.push('the tab strip does not filter tabs by each page gate')

if (fails.length) {
  console.error('SCAN-1446 FAIL\n- ' + fails.join('\n- '))
  process.exit(1)
}
console.log('SCAN-1446 ok: Seeders is one link with Businesses, Listings and Events tabs')
