#!/usr/bin/env node
// SCAN-1448: QR Studio (Codes, Scans) and Practices (Library, Health) are each ONE admin sidebar link
// with a tab strip. Fails when a page leaves its family, stops rendering the strip, or goes back to its
// own title.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(p, 'utf8')
const fails = []
const studio = read('lib/nav/studio.ts')
const refs = [
  "{ leaf: 'qr', family: 'QR Studio', tab: 'Codes' }",
  "{ leaf: 'qr-stats', tabOf: 'qr', tab: 'Scans' }",
  "{ leaf: 'content-practices', family: 'Practices', tab: 'Library' }",
  "{ leaf: 'content-practices-health', tabOf: 'content-practices', tab: 'Health' }",
]
for (const ref of refs) if (!studio.includes(ref)) fails.push(`the admin catalog is missing ${ref}`)
const pages = [
  ['/admin/qr', 'QR Studio'], ['/admin/qr/stats', 'QR Studio'],
  ['/admin/content/practices', 'Practices'], ['/admin/content/practices/health', 'Practices'],
]
for (const [href, title] of pages) {
  const src = read(`app/(main)${href}/page.tsx`)
  if (!src.includes(`<AdminFamilyTabs page="${href}" />`)) fails.push(`${href} does not render its tabs`)
  if (!src.includes(`title="${title}"`)) fails.push(`${href} is not titled ${title}`)
}

if (fails.length) {
  console.error('SCAN-1448 FAIL\n- ' + fails.join('\n- '))
  process.exit(1)
}
console.log('SCAN-1448 ok: QR Studio and Practices are each one link with tabs')
