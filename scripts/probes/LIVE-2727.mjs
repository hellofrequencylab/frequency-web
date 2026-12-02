#!/usr/bin/env node
// LIVE-2727: saving what a member card opens never upserts card_faces on a partial owner index (42P10 on every save).
import { readFileSync } from 'node:fs'
const files = ['lib/member-cards/store.ts', 'lib/member-cards/staff-actions.ts']
const bad = []
for (const f of files) {
  const src = readFileSync(f, 'utf8')
  if (/from\('card_faces'\)\.upsert\(/.test(src)) bad.push(`${f} still upserts card_faces with ON CONFLICT on a partial index`)
  if (!/saveFaceRow\(/.test(src)) bad.push(`${f} does not save through saveFaceRow`)
}
const helper = readFileSync('lib/member-cards/save-face-row.ts', 'utf8')
if (!/\.update\(row\)\.eq\('id', id\)/.test(helper) || !/\.insert\(\{ \.\.\.row, \[ownerCol\]: ownerId \}\)/.test(helper)) bad.push('saveFaceRow does not update by id or insert with the owner column')
if (bad.length) {
  console.error(bad.join('\n'))
  process.exit(1)
}
console.log('LIVE-2727 card face saves without ON CONFLICT: ok')
