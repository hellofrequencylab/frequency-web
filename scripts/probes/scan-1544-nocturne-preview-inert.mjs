#!/usr/bin/env node
// SCAN-1544: the Nocturne accent preview iframe is inert.
// Static read, no render (probe CPU ceiling).
import { existsSync, readFileSync } from 'node:fs'

const f = 'components/frequency/site/pages/themes/frequency-midnight.tsx'
if (!existsSync(f)) process.exit(79)
const src = readFileSync(f, 'utf8')
const tag = (src.match(/<iframe[^>]*title="Sample site in your accent"[^>]*>/) || [])[0]
if (!tag) process.exit(79)
if (!/\binert\b/.test(tag)) {
  console.error('the Nocturne accent preview iframe is not inert, so keyboard focus can enter the sample site')
  process.exit(1)
}
console.log('SCAN-1544: the Nocturne preview frame is inert')
