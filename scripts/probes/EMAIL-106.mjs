#!/usr/bin/env node
// EMAIL-106: Daniel Tyack's personal list (`imported_contacts`) gets invitations to join Frequency. A person on it who
// joins keeps source='import' and gains a profile_id, and kept getting the invitations. This probe passes while the
// imported_contacts audience drops every row that has a profile_id.
import { readFileSync } from 'node:fs'

const src = readFileSync(new URL('../../lib/studio/campaigns.ts', import.meta.url), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
const fails = []
const at = src.indexOf("parsed.slug === 'imported_contacts'")
const end = src.indexOf('readContactRows', at)
const branch = at > 0 && end > at ? src.slice(at, end) : ''
if (!branch) fails.push('could not find the imported_contacts audience (re-check this probe)')
else if (!/\.is\('profile_id', null\)/.test(branch)) fails.push('the personal list still includes people who already joined')
if (fails.length) { console.error(`EMAIL-106 FAIL\n - ${fails.join('\n - ')}`); process.exit(1) }
console.log('EMAIL-106 ok: the personal list holds only people who have not joined')
