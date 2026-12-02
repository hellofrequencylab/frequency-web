#!/usr/bin/env node
// SCAN-1545: the Features page guide links are at least 24px tall.
// Static read, no render (probe CPU ceiling).
import { existsSync, readFileSync } from 'node:fs'

const f = 'app/themes/frequency/site-pages-a.css'
if (!existsSync(f)) process.exit(79)
const src = readFileSync(f, 'utf8')
const rule = (src.match(/\.pa-features \.fth \.more\{[^}]*\}/) || [])[0]
if (!rule) process.exit(79)
const mh = rule.match(/min-height:(\d+)px/)
if (!mh || Number(mh[1]) < 24) {
  console.error('.pa-features .fth .more has no 24px min-height, so each guide link is about 14px tall on phones')
  process.exit(1)
}
console.log('SCAN-1545: Features guide links are tall enough to tap')
