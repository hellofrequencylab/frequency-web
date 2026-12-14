// SCAN-1618: a visitor never reads the standard Space page's notes to the owner. On 2026-12-14 five live Space pages
// (Kundalini, Longtable Trips, Winter Solstice, Aber Stoat Books, Vision to Action) showed "Edit this block to make it
// yours" and "Your number: something worth counting" to the public and to Google. Owner ruling 2026-12-14: hide the
// untouched sample blocks from visitors; the owner still sees and edits them.
import { readFileSync } from 'node:fs'
const fail = (m) => { console.error('SCAN-1618: ' + m); process.exit(1) }
const lib = readFileSync('lib/spaces/standard-page.ts', 'utf8')
if (!/export function withoutStarterPrompts/.test(lib)) fail('no visitor filter for untouched sample blocks')
for (const p of ['app/(public)/spaces/[slug]/page.tsx', 'app/(main)/spaces/[slug]/(profile)/full/page.tsx']) {
  if (!readFileSync(p, 'utf8').includes('parseEntityLayout(withoutStarterPrompts(rawLayout))')) fail(`${p} renders the owner's sample words to visitors`)
}
console.log('ok')
