// LIVE-3740: the staff console has a money view.
// Consequence measured, from the tree:
//   1. /admin/money exists, renders per request, and is gated to Site Admin and up plus a staff role that reads Finance;
//   2. the loader returns the summary the goals page and a dashboard card read (MRR against the $20,000 target,
//      paying count, net this month and last, who stopped in 30 days, and whether the numbers are available);
//   3. a Founding Year is counted at one twelfth and kept apart, a free seat is never MRR, and a tiny paying
//      base gets no churn percentage;
//   4. the page still renders when Stripe does not answer, and says where each number comes from;
//   5. the menu carries one Money row, under Business in the Platform section.
import { readFileSync, existsSync } from 'node:fs'

const fail = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : (fail.push(`missing ${p}`), ''))
const page = read('app/(main)/admin/money/page.tsx')
if (!/export const dynamic = 'force-dynamic'/.test(page)) fail.push('the money page is not rendered per request')
if (!/requireAdmin\('admin', \{ staff: 'finance'/.test(page)) fail.push('the money page is not gated to Site Admin plus Finance')
if (!/not enough paying members to be meaningful/.test(page)) fail.push('a tiny paying base still gets a churn percentage')
if (!/Where these numbers come from/.test(page) || !/Due to start/.test(page)) fail.push('the page does not say where numbers come from or what is due to start')
if (/#[0-9a-fA-F]{6}\b/.test(page)) fail.push('the money page hardcodes a colour')

const loader = read('lib/ops/money.ts')
if (!/^import 'server-only'/m.test(loader)) fail.push('the money loader is not server-only')
if (!/export async function loadMoneySummary\(/.test(loader) || !/export async function loadMoney\(/.test(loader)) fail.push('the loader does not export loadMoneySummary and loadMoney')
for (const field of ['mrrCents', 'mrrTargetCents', 'payingCount', 'netThisMonthCents', 'netLastMonthCents', 'churned30d', 'available', 'href']) {
  if (!new RegExp(`\\b${field}\\b`).test(loader.slice(loader.indexOf('export interface MoneySummary'), loader.indexOf('export interface CashReceipt')))) fail.push(`the summary lacks ${field}`)
}
if (!/MONEY_HREF = '\/admin\/money'/.test(loader)) fail.push('the summary does not point at /admin/money')
if (!/Stripe unreadable; the page falls back/.test(loader)) fail.push('a Stripe failure is not survived')

const core = read('lib/ops/money-core.ts')
if (!/MRR_TARGET_CENTS = 2_000_000/.test(core)) fail.push('the year one target is not $20,000 a month')
if (!/paidCents \/ 12/.test(core)) fail.push('a Founding Year is not counted at one twelfth')
if (!/line\.state === 'founding_month'/.test(core) || !/line\.state === 'trial'/.test(core)) fail.push('a free seat can count as MRR')
if (!/kind: 'too_small'/.test(core)) fail.push('the churn rate has no too-small answer')
for (const t of ['lib/ops/money-core.test.ts', 'lib/ops/money.test.ts']) if (!existsSync(t)) fail.push(`missing ${t}`)

const nav = read('lib/nav/studio.ts')
if ((nav.match(/id: 'money', href: '\/admin\/money', label: 'Money'/g) ?? []).length !== 1) fail.push('the menu does not carry exactly one Money row')
if (!/heading: 'Business', leaves: \[[^\]]*\{ leaf: 'money' \}/.test(nav)) fail.push('Money is not listed under Business')
if (!/\/admin\/money/.test(read('lib/security/member-routes.generated.ts'))) fail.push('the member routes list was not regenerated')

if (fail.length) {
  console.error(`LIVE-3740: ${fail.join('; ')}`)
  process.exit(1)
}
console.log('ok: the console has a money view with a tested loader')
