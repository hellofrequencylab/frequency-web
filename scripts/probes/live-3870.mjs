// LIVE-3870: each month, what Frequency keeps in Stripe is split 50/50 between Daniel and Emily up to $5,000
// each, the rest stays, and the ledger is visible. Consequence measured, from the tree:
//   1. the rule holds the owner's numbers: $5,000 cap each, after fees and refunds, everything Frequency keeps,
//      from Dec 14 2026 Pacific, both payees paid out to their own Stripe;
//   2. a payee is paid only into the account on their own profile, and only while STARTUP_SPLIT_LIVE is on;
//   3. the cron runs the split and /admin/money shows the ledger (who, per month, from which payments, owed);
//   4. the retired split no longer claims payments from the start on; the rules are tested.
import { existsSync, readFileSync } from 'node:fs'

const fail = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : (fail.push(`missing ${p}`), ''))
const core = read('lib/billing/startup-split-core.ts')
const io = read('lib/billing/startup-split.ts')
const test = read('lib/billing/startup-split-core.test.ts')
const cron = read('app/api/cron/reconcile-transfers/route.ts')
const page = read('app/(main)/admin/money/page.tsx')
const section = read('app/(main)/admin/money/startup-split-section.tsx')
const old = read('lib/billing/partner-split.ts')
const env = read('.env.example')

if (!/capPerPayeeCents: 500_000/.test(core)) fail.push('cap is not $5,000 each')
if (!/basis: 'after_fees'/.test(core) || !/scope: 'all_kept'/.test(core)) fail.push('basis or scope is not the owner ruling')
if (!/startsAtMs: Date\.parse\('2026-12-14T08:00:00Z'\)/.test(core)) fail.push('start is not Dec 14 2026 Pacific')
if (!/fe736a9c-c592-440f-b5a0-2e729ac2986e', name: 'Emily Rajcic', paysOut: true/.test(core)) fail.push('Emily is not a payee')
if (!/c1d40f58-318b-4c7b-a331-21788d632fc9', name: 'Daniel Tyack', paysOut: true/.test(core)) fail.push('Daniel is not a paid-out payee')
if (!/envFlag\('STARTUP_SPLIT_LIVE'\)/.test(io) || !/if \(!result\.live\) return result/.test(io)) fail.push('money can move without STARTUP_SPLIT_LIVE')
if (!/stripe_account_id/.test(io) || !/state !== 'ready'\) continue/.test(io)) fail.push('a payee can be paid somewhere other than their own ready account')
if (!/^STARTUP_SPLIT_LIVE=$/m.test(env)) fail.push('switch not listed blank in .env.example')
if (!/reconcileStartupSplit\(\)/.test(cron)) fail.push('cron does not run the split')
if (!/<StartupSplitSection \/>/.test(page) || !/owedCents/.test(section) || !/r\.chargeId/.test(section)) fail.push('money page lacks the ledger')
if (!/pi\.created \* 1000 >= STARTUP_SPLIT\.startsAtMs/.test(old)) fail.push('retired split can still claim new payments')
if (!/stops at \$5,000 each/.test(test) || !/never the host's/.test(test) || !/room a refund freed/.test(test)) fail.push('the rules are not tested')
if (/—/.test(section)) fail.push('copy has an em dash')
if (/affiliate|kickback|commission/i.test(core + io + section)) fail.push('LIVE-607 words')
if (fail.length) {
  console.error(`LIVE-3870: ${fail.join('; ')}`)
  process.exit(1)
}
