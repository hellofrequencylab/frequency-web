#!/usr/bin/env node
// EMAIL-104: a long Text or Prose body (an email story, a site section) is kept whole on save, not cut at 2,000 characters.
import { readFileSync } from 'node:fs'
const src = readFileSync('lib/entity-blocks/block-content.ts', 'utf8')
const fields = readFileSync('lib/entity-blocks/contract/from-fields.ts', 'utf8')
const bad = []
const m = /export const MAX_RICH_TEXT = ([\d_]+)/.exec(src)
if (!m || Number(m[1].replace(/_/g, '')) < 10000) bad.push('no rich text bound of at least 10,000 characters')
if (!/decodeEntitiesDeep\(raw\)\.slice\(0, MAX_RICH_TEXT\)/.test(src)) bad.push('sanitizeInlineHtml still cuts at the 2,000-character label bound')
if (!/const input = raw\.slice\(0, MAX_RICH_TEXT\)/.test(src)) bad.push('the plain-text projection still cuts at 2,000 characters')
if (!/case 'textarea':\s*\n(?:\s*\/\/.*\n)*\s*return z\.string\(\)\.max\(MAX_RICH_TEXT\)/.test(fields)) bad.push('the block schema still refuses a long body')
if (bad.length) {
  console.error(bad.join('\n'))
  process.exit(1)
}
console.log('EMAIL-104 long rich text kept whole: ok')
