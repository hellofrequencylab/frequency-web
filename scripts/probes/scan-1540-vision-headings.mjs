#!/usr/bin/env node
// SCAN-1540: the /build/vision page has a heading outline (one h1, at least three h2).
// Static read, no render (probe CPU ceiling).
import { existsSync, readFileSync } from 'node:fs'

const f = 'app/(brief)/build/vision/vision-markup.tsx'
if (!existsSync(f)) process.exit(79)
const src = readFileSync(f, 'utf8')
const h1 = (src.match(/<h1[\s>]/g) || []).length
const h2 = (src.match(/<h2[\s>]/g) || []).length
if (h1 !== 1 || h2 < 3) {
  console.error(`/build/vision has ${h1} h1 and ${h2} h2; it needs one h1 and an h2 per section`)
  process.exit(1)
}
console.log(`SCAN-1540: /build/vision has one h1 and ${h2} h2`)
