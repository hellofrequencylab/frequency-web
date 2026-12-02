#!/usr/bin/env node
// SCAN-1466: Support is a tab of Conversations, not a second inbox link under Community. Fails when
// either page leaves the family, stops rendering the tab strip or the shared Conversations title, or
// when Support is listed a second time.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(p, 'utf8')
const fails = []
const studio = read('lib/nav/studio.ts')
const refs = [
  "{ leaf: 'crm-conversations', family: 'Conversations', tab: 'Inbox' }",
  "{ leaf: 'support', tabOf: 'crm-conversations', tab: 'Support tickets' }",
]
for (const ref of refs) if (!studio.includes(ref)) fails.push(`the admin catalog is missing ${ref}`)
if (studio.split("{ leaf: 'support'").length !== 2) fails.push('Support is listed in more than one place')
for (const href of ['/admin/crm/conversations', '/admin/support']) {
  const src = read(`app/(main)${href}/page.tsx`)
  if (!src.includes(`<AdminFamilyTabs page="${href}" />`)) fails.push(`${href} does not render its tabs`)
  if (!src.includes('title="Conversations"')) fails.push(`${href} is not titled Conversations`)
}

if (fails.length) {
  console.error('SCAN-1466 FAIL\n- ' + fails.join('\n- '))
  process.exit(1)
}
console.log('SCAN-1466 ok: Support is a tab of Conversations')
