// LIVE-3797: 24 more team onboarding Auto tasks are checked off by a proof instead of a tick. Fails while
// fewer than 74 Auto tasks have a proof, while a newly grounded key is missing, or if a proof writes.
import { existsSync, readFileSync } from 'node:fs'

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []

const proofs = read('lib/team/onboarding/proofs.ts')
const keys = [...proofs.matchAll(/^  (?:'(L\d\.\d+)'|([ABC]\d+)): /gm)].map((m) => m[1] ?? m[2])
if (keys.length < 74) bad.push(`only ${keys.length} Auto tasks have a proof (74 expected)`)
const added = ['B4', 'C16', 'C21', 'L1.3', 'L1.4', 'L1.8', 'L1.11', 'L2.2', 'L2.4', 'L3.2', 'L3.3', 'L3.4', 'L3.5', 'L3.6', 'L3.9', 'L3.11', 'L4.1', 'L4.12', 'L5.3', 'L5.11', 'L7.1', 'L8.3', 'L9.2', 'L9.3']
for (const k of added) if (!keys.includes(k)) bad.push(`no proof for ${k}`)
if (/\.(insert|update|upsert|delete)\(/.test(proofs)) bad.push('a proof writes to the database')

if (bad.length) {
  console.error(`LIVE-3797 failing:\n  - ${bad.join('\n  - ')}`)
  process.exit(1)
}
console.log(`LIVE-3797 ok: ${keys.length} Auto tasks have a proof`)
