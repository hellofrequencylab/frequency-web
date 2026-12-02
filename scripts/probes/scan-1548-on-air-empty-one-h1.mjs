#!/usr/bin/env node
// SCAN-1548: the Mindless empty state has one h1.
// Static read, no render (probe CPU ceiling).
import { existsSync, readFileSync } from 'node:fs'

const f = 'app/(main)/on-air/page.tsx'
if (!existsSync(f)) process.exit(79)
const src = readFileSync(f, 'utf8')
const i = src.indexOf('practices.length === 0')
if (i < 0) process.exit(79)
const j = src.indexOf('<MindlessEmpty', i)
if (j < 0) process.exit(79)
if (/<h1[\s>]/.test(src.slice(i, j))) {
  console.error('the empty-practices branch renders its own h1 next to MindlessEmpty, whose MemberHead already has one')
  process.exit(1)
}
console.log('SCAN-1548: the Mindless empty state has one h1')
