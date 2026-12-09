// SCAN-1575: the platform's own Space (/spaces/hq) described itself as "Frequency: a business on Frequency."
// in production (2026-12-09 health pass). A Space whose brand is the site name says what the site is.
import { readFileSync } from 'node:fs'
const src = readFileSync('lib/spaces/profile-metadata.ts', 'utf8')
const ok = /ownSpace\s*\?\s*snippet\(SITE_DESCRIPTION\)/.test(src)
if (!ok) {
  console.error('SCAN-1575 FAIL: the platform Space still gets the "a business on Frequency" description')
  process.exit(1)
}
console.log('SCAN-1575 ok: the platform Space describes the site')
