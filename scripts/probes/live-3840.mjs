#!/usr/bin/env node
// LIVE-3840: the Operations staff role reads the money numbers (owner 2026-12-14), so a COO on that role
// sees the Money and Budget pages and their cards on Today. Read only: it must not gain finance write.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const fail = []
const roles = read('lib/core/staff-roles.ts')
const block = roles.match(/\n  operations: \{([\s\S]*?)\n  \},/)
if (!block) fail.push('the Operations capability block was not found')
else {
  if (!/finance: 'read'/.test(block[1])) fail.push('Operations does not read finance')
  if (/finance: 'write'/.test(block[1])) fail.push('Operations can write finance')
}
for (const page of ['app/(main)/admin/money/page.tsx', 'app/(main)/admin/budget/page.tsx']) {
  if (!/staff: 'finance', staffLevel: 'read'/.test(read(page))) fail.push(`${page} is not gated on finance read`)
}
const cards = read('lib/dashboards/cards.ts')
for (const key of ['coo-money', 'coo-budget']) {
  const line = cards.split('\n').find((l) => l.includes(`key: '${key}'`)) ?? ''
  if (!/need: \{ domain: 'finance', level: 'read' \}/.test(line)) fail.push(`the ${key} card is not gated on finance read`)
}
if (fail.length) { console.error(`LIVE-3840: ${fail.join('; ')}`); process.exit(1) }
console.log('ok: Operations reads finance, so a COO on that role sees Money and Budget')
