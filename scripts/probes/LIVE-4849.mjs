// LIVE-4849: notifications.reference_id is a uuid column, but the Space donation, member-join and guest-join
// notices wrote the Space SLUG there. The insert failed ("invalid input syntax for type uuid"), and because the
// donation notice runs strict inside the checkout reconciler, every checkout.session.completed for a Space gift
// failed the Stripe webhook and the /orders settle-on-return (Dec 24 2026 owner test buys on danieltyack).
// This probe holds the consequence: no billing notice addresses a Space by slug.
// Run: node scripts/probes/LIVE-4849.mjs
import fs from 'node:fs'

const bad = []
for (const file of fs.readdirSync('lib/billing')) {
  if (!file.endsWith('.ts') || file.endsWith('.test.ts')) continue
  const src = fs.readFileSync(`lib/billing/${file}`, 'utf8')
  if (/referenceId:\s*space\.slug/.test(src)) bad.push(`lib/billing/${file} writes a Space slug into notifications.reference_id`)
}
const donation = fs.readFileSync('lib/billing/donation-receipt.ts', 'utf8')
if (!/referenceType: 'space',\s*(\/\/[^\n]*\n\s*)*referenceId: gift\.spaceId,/.test(donation)) bad.push('the donation notice no longer addresses the Space by id')
if (bad.length) { for (const b of bad) console.error('✗ ' + b); process.exit(1) }
console.log('✓ LIVE-4849: Space billing notices carry the Space id, so the webhook can write them')
