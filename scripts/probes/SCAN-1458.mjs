#!/usr/bin/env node
// SCAN-1458: marketing lives in ONE place. Control panel, Automations and Nurture are tabs of the
// People & Messages Marketing link (with Campaigns), not three more links under Growth. Fails when a
// page leaves the family, when one of the four pages stops rendering the tab strip or the shared
// Marketing title, or when Growth lists one of the three again.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(p, 'utf8')
const fails = []
const studio = read('lib/nav/studio.ts')
const refs = [
  "{ leaf: 'crm-marketing', family: 'Marketing', tab: 'Campaigns' }",
  "{ leaf: 'marketing-control-panel', tabOf: 'crm-marketing', tab: 'Control panel' }",
  "{ leaf: 'marketing-automations', tabOf: 'crm-marketing', tab: 'Automations' }",
  "{ leaf: 'marketing-nurture', tabOf: 'crm-marketing', tab: 'Nurture' }",
]
for (const ref of refs) if (!studio.includes(ref)) fails.push(`the admin catalog is missing ${ref}`)
for (const leaf of ['marketing-control-panel', 'marketing-automations', 'marketing-nurture']) {
  if (studio.split(`{ leaf: '${leaf}'`).length !== 2) fails.push(`${leaf} is listed in more than one place`)
}
const pages = ['/admin/crm/marketing', '/admin/marketing/messaging/control-panel', '/admin/marketing/automations', '/admin/marketing/nurture']
for (const href of pages) {
  const src = read(`app/(main)${href}/page.tsx`)
  if (!src.includes(`<AdminFamilyTabs page="${href}" />`)) fails.push(`${href} does not render its tabs`)
  if (!src.includes('title="Marketing"')) fails.push(`${href} is not titled Marketing`)
}

if (fails.length) {
  console.error('SCAN-1458 FAIL\n- ' + fails.join('\n- '))
  process.exit(1)
}
console.log('SCAN-1458 ok: marketing is one link under People & Messages')
