#!/usr/bin/env node
// SCAN-1551: the training page's read-only note meets text contrast.
// Static read, no render (probe CPU ceiling).
import { existsSync, readFileSync } from 'node:fs'

const f = 'app/(main)/admin/content/training/page.tsx'
if (!existsSync(f)) process.exit(79)
const src = readFileSync(f, 'utf8')
const m = src.match(/<p className="([^"]*)">\s*Editing needs community staff write access/)
if (!m) process.exit(79)
if (/\btext-subtle\b/.test(m[1])) {
  console.error('the read-only note uses text-subtle, 4.46:1 on the tinted panel')
  process.exit(1)
}
console.log('SCAN-1551: the read-only note meets contrast')
