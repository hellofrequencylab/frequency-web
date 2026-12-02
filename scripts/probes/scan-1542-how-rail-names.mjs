#!/usr/bin/env node
// SCAN-1542: the /build/how section rail keeps link names on narrow screens.
// Static read, no render (probe CPU ceiling).
import { existsSync, readFileSync } from 'node:fs'

const f = 'app/(brief)/build/how/brief.css'
if (!existsSync(f)) process.exit(79)
const src = readFileSync(f, 'utf8')
if (/\.rp-rail a span\{display:none\}/.test(src)) {
  console.error('brief.css hides .rp-rail labels with display:none, so the nine rail links have no accessible name on phones')
  process.exit(1)
}
console.log('SCAN-1542: rail labels stay in the accessibility tree')
