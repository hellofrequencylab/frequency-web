#!/usr/bin/env node
// SCAN-1549: the Spotlight preview does not render a main landmark or an h1.
// Static read, no render (probe CPU ceiling).
import { existsSync, readFileSync } from 'node:fs'

const f = 'components/spotlight/link-in-bio.tsx'
if (!existsSync(f)) process.exit(79)
const src = readFileSync(f, 'utf8')
if (/<main className=\{`relative/.test(src)) {
  console.error('LinkInBioPage renders <main> even in preview, nesting a second main (and its h1) inside the Spotlight editor')
  process.exit(1)
}
console.log('SCAN-1549: the Spotlight preview adds no landmark of its own')
