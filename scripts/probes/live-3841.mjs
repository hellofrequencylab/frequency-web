// LIVE-3841: team onboarding task facts match the real screens. Fails while a tour points at a page that
// cannot do the task, at the live walkthrough booking page, or while the seeder proof needs a published listing.
import { existsSync, readFileSync } from 'node:fs'

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const tasks = read('lib/team/onboarding/tasks.ts')
const proofs = read('lib/team/onboarding/proofs.ts')
const line = (key) => tasks.split('\n').find((l) => l.includes(`t('${key}',`)) ?? ''
const bad = []

if (!line('L1.10').includes("'/admin/import'")) bad.push('L1.10 does not tour the import page')
if (line('L3.11').includes("'/walkthrough', 'Book")) bad.push('L3.11 tours the live walkthrough page, which books a real slot')
if (!line('L3.11').includes("sb('/book')")) bad.push('L3.11 does not tour the sandbox Book page')
if (!line('L4.11').includes("'/admin/growth/funnels'")) bad.push('L4.11 tours a page its proof cannot see')
if (!line('L2.1').includes('6 house programs')) bad.push('L2.1 does not count 6 house programs')
const seeder = proofs.slice(proofs.indexOf("'L5.11':"), proofs.indexOf("'L5.11':") + 260)
if (!seeder || seeder.includes('applied_listing_id')) bad.push('L5.11 proof needs a published listing')

if (bad.length) {
  console.error(`LIVE-3841 failing:\n  - ${bad.join('\n  - ')}`)
  process.exit(1)
}
console.log('LIVE-3841 ok: the task facts match the real screens')
