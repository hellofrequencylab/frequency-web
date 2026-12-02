#!/usr/bin/env node
// SCAN-1449: Circles (Circles, Templates), Verification (Partners, Non Profits) and Vera (Config, Help
// gaps, AI Studio) are each ONE admin sidebar link. Fails when a page leaves its family, when a
// Circles or Verification page stops rendering the tab strip or its shared title, or when partner
// verification is listed under Community again.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(p, 'utf8')
const fails = []
const studio = read('lib/nav/studio.ts')
const refs = [
  "{ leaf: 'circles', family: 'Circles', tab: 'Circles' }",
  "{ leaf: 'circle-templates', tabOf: 'circles', tab: 'Templates' }",
  "{ leaf: 'personas', family: 'Verification', tab: 'Partners' }",
  "{ leaf: 'nonprofit-verifications', tabOf: 'personas', tab: 'Non Profits' }",
  "{ leaf: 'vera-ai', family: 'Vera', tab: 'Config' }",
  "{ leaf: 'vera-help-gaps', tabOf: 'vera-ai', tab: 'Help gaps' }",
  "{ leaf: 'vera-studio', tabOf: 'vera-ai', tab: 'AI Studio' }",
]
for (const ref of refs) if (!studio.includes(ref)) fails.push(`the admin catalog is missing ${ref}`)
if ((studio.match(/\{ leaf: 'personas'/g) ?? []).length !== 1) fails.push('partner verification is listed in more than one place')
const pages = [
  ['/admin/circles', 'Circles'], ['/admin/circle-templates', 'Circles'],
  ['/admin/personas', 'Verification'], ['/admin/nonprofit-verifications', 'Verification'],
]
for (const [href, title] of pages) {
  const src = read(`app/(main)${href}/page.tsx`)
  if (!src.includes(`<AdminFamilyTabs page="${href}" />`)) fails.push(`${href} does not render its tabs`)
  if (!src.includes(`title="${title}"`)) fails.push(`${href} is not titled ${title}`)
}

if (fails.length) {
  console.error('SCAN-1449 FAIL\n- ' + fails.join('\n- '))
  process.exit(1)
}
console.log('SCAN-1449 ok: Circles, Verification and Vera are each one link')
