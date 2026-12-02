#!/usr/bin/env node
// SCAN-1467: one People link. The platform member list and the contacts list are two tabs behind one
// door under People & Messages, and the scored member drill no longer wears the retired cockpit name.
// Fails when either page leaves the family, stops rendering the tab strip or leaves People & Messages,
// when Members is listed a second time, or when the retired name returns to the drill page.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(p, 'utf8')
const fails = []
const studio = read('lib/nav/studio.ts')
const refs = [
  "{ leaf: 'crm-contacts', family: 'People', tab: 'Contacts' }",
  "{ leaf: 'members', tabOf: 'crm-contacts', tab: 'Members' }",
]
for (const ref of refs) if (!studio.includes(ref)) fails.push(`the admin catalog is missing ${ref}`)
if (studio.split("{ leaf: 'members'").length !== 2) fails.push('Members is listed in more than one place')
for (const href of ['/admin/crm/contacts', '/admin/members']) {
  const src = read(`app/(main)${href}/page.tsx`)
  if (!src.includes(`<AdminFamilyTabs page="${href}" />`)) fails.push(`${href} does not render its tabs`)
  if (!src.includes('eyebrow="People & Messages"')) fails.push(`${href} does not sit under People & Messages`)
}
const drill = read('app/(main)/admin/crm/members/page.tsx')
if (/Resonance cockpit/.test(drill.split('export default')[1] ?? drill)) fails.push('the member drill page still links back under the retired cockpit name')

if (fails.length) {
  console.error('SCAN-1467 FAIL\n- ' + fails.join('\n- '))
  process.exit(1)
}
console.log('SCAN-1467 ok: one People link, Contacts and Members')
