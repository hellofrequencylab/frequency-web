#!/usr/bin/env node
// SCAN-1546: the marketplace header does not force an h1 on every marketplace page.
// Static read, no render (probe CPU ceiling).
import { existsSync, readFileSync } from 'node:fs'

const f = 'components/frequency/members/marketplace/area-nav.tsx'
if (!existsSync(f)) process.exit(79)
const src = readFileSync(f, 'utf8')
if (/<h1 className="h1">\s*Marketplace/.test(src)) {
  console.error('FqMarketHeader always renders <h1>Marketplace near you.</h1>, so every marketplace form page has two h1')
  process.exit(1)
}
console.log('SCAN-1546: the marketplace header no longer forces a second h1')
