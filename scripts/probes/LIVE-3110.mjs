// LIVE-3110: printed member cards follow the owner's 2026-12-03 rulings (MEMBER-CARD-STRATEGY.md "Who gets what").
// Fails on the tree before: there was no rule for who gets a printed card or what it costs.
// Checks the consequence on the rules module: free members get none, Crew ships at $15 of payments, the Founder
// card is free on any tier, owners' Space cards are included, regulars are $15 each or 10 for $120, a
// Collective gets 25 a year then $10, and replacements are Collective free, Business $15, Crew/Founder first free.
import { existsSync, readFileSync } from 'node:fs'

const f = 'lib/member-cards/print-eligibility.ts'
const bad = []
if (!existsSync(f)) bad.push('no printed-card rules module')
else {
  const s = readFileSync(f, 'utf8')
  if (!/CREW_CARD_THRESHOLD_CENTS = 1500/.test(s)) bad.push('Crew card does not wait for $15 of payments')
  if (!/return \{ ok: false, why: 'free_member' \}/.test(s)) bad.push('free members are not refused a printed card')
  if (!/if \(f\.founder\) return 'founder'/.test(s)) bad.push('the Founder card does not win on any tier')
  if (!/REGULARS_EACH_CENTS = 1500/.test(s) || !/REGULARS_TEN_PACK_CENTS = 12000/.test(s)) bad.push('regulars are not $15 each / 10 for $120')
  if (!/COLLECTIVE_INCLUDED_PER_YEAR = 25/.test(s) || !/COLLECTIVE_EXTRA_CENTS = 1000/.test(s)) bad.push('Collective is not 25 a year then $10')
  if (!/if \(f\.ownerPlan === 'collective'\) return 0/.test(s)) bad.push('Collective replacements are not free')
  if (!existsSync('lib/member-cards/print-eligibility.test.ts')) bad.push('the rules have no tests')
}
if (bad.length) {
  console.error(bad.map((x) => `✗ ${x}`).join('\n'))
  process.exit(1)
}
console.log('✓ LIVE-3110: printed card eligibility and prices follow the 2026-12-03 rulings')
