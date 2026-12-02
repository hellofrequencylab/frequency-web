#!/usr/bin/env node
// SCAN-1541: SiteFx's card light does not select Tailwind's `block` utility.
// Static read, no render (probe CPU ceiling).
import { existsSync, readFileSync } from 'node:fs'

const f = 'components/frequency/site/shell/site-fx.tsx'
if (!existsSync(f)) process.exit(79)
const src = readFileSync(f, 'utf8')
if (/['",]\s*div\.block\s*[,'"]/.test(src)) {
  console.error('site-fx.tsx still selects div.block, which matches every Tailwind `block` div and inserts spans into React-owned markup')
  process.exit(1)
}
console.log('SCAN-1541: SiteFx no longer selects div.block')
