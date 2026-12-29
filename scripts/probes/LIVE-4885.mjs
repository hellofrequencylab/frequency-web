// LIVE-4885: every printed member card has a record before anything is sent to the print vendor.
// Fails on the tree before: no member_card_prints table, no reader of the facts the card rules need.
// Checks the consequence: the table is service role only, a double click can never record two "first"
// cards for one member and design, and the facts reader fails safe to "no card".
import { existsSync, readdirSync, readFileSync } from 'node:fs'

const bad = []
const mig = readdirSync('supabase/migrations').find((f) => /_member_card_prints\.sql$/.test(f))
if (!mig) bad.push('no member_card_prints migration')
else {
  const s = readFileSync(`supabase/migrations/${mig}`, 'utf8')
  if (!/revoke all on table public\.member_card_prints from public, anon, authenticated/.test(s)) bad.push('the table is not service role only')
  if (!/member_card_prints_one_first_idx[\s\S]*where reason = 'first' and status not in \('cancelled', 'failed'\)/.test(s)) bad.push('two first cards can be recorded for one member')
}
if (!/^member_card_prints\s+internal$/m.test(readFileSync('scripts/table-grants.txt', 'utf8'))) bad.push('table-grants does not list it internal')
const store = 'lib/member-cards/print-store.ts'
if (!existsSync(store)) bad.push('no facts reader')
else {
  const s = readFileSync(store, 'utf8')
  if (!/recordedDuesCents\(profileId\)/.test(s) || !/revenue_type', 'dues'/.test(readFileSync('lib/finance/member-dues.ts', 'utf8'))) bad.push('Crew payments are not read from recorded dues')
  if (!/foundingRecognized\(r\)/.test(s)) bad.push('the Founder badge is not the one shared rule')
  if (!/catch \{\s*return NONE/.test(s)) bad.push('the reader does not fail safe to no card')
}
if (bad.length) {
  console.error(bad.map((x) => `✗ ${x}`).join('\n'))
  process.exit(1)
}
console.log('✓ LIVE-4885: printed cards are recorded, service role only, one first card per member and design')
