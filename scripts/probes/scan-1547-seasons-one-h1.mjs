#!/usr/bin/env node
// SCAN-1547: the admin Seasons page has one h1.
// Static read, no render (probe CPU ceiling).
import { existsSync, readFileSync } from 'node:fs'

const page = 'app/(main)/admin/content/seasons/page.tsx'
const header = 'components/admin/entity-header.tsx'
if (!existsSync(page) || !existsSync(header)) process.exit(79)
const p = readFileSync(page, 'utf8')
const h = readFileSync(header, 'utf8')
const usesBoth = /<AdminTemplate/.test(p) && /<EntityHeader/.test(p)
const alwaysH1 = /<h1[\s>]/.test(h) && !/(as|level|headingLevel)\??:/.test(h)
const passesLower = /<EntityHeader[\s\S]*?(as=["']h2["']|level=\{2\}|headingLevel=\{2\})/.test(p)
if (usesBoth && (alwaysH1 || !passesLower)) {
  console.error('/admin/content/seasons renders AdminTemplate (h1) and EntityHeader (h1): two h1 on one page')
  process.exit(1)
}
console.log('SCAN-1547: the Seasons page has one h1')
