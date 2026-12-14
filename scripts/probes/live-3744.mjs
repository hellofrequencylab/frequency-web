// LIVE-3744: the COO can see what Frequency spends each month against a limit.
// Consequence measured, from the tree:
//   1. /admin/budget exists, renders per request, is gated like /admin/money (Site Admin and up plus a staff
//      role that reads Finance), and is in the Console menu under Business;
//   2. the rules are pure and tested: eight categories, AI and Ads live and the rest by hand, a category with
//      nothing entered is "not entered" and a failed read "not available" (never $0), over is said in words,
//      and the projection uses only the live categories;
//   3. the loader reads AI from the usage ledger (paged) and Ads through Site Watch's Google sign-in, each
//      failing on its own, and returns the summary a dashboard card reads;
//   4. the four writes are Site Admin and up, validated with zod and audited; an entry above the agreed
//      spending limit is flagged for both;
//   5. the page still renders when the tables are not there yet, and the two tables ship RLS on, service
//      role only, declared in every contract file.
import { existsSync, readFileSync } from 'node:fs'

const fail = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : (fail.push(`missing ${p}`), ''))
const page = read('app/(main)/admin/budget/page.tsx')
const action = read('app/(main)/admin/budget/actions.ts')
const io = read('lib/ops/budget.ts')
const core = read('lib/ops/budget-core.ts')
const coreTest = read('lib/ops/budget-core.test.ts')
const ioTest = read('lib/ops/budget.test.ts')
const studio = read('lib/nav/studio.ts')
const sql = read('supabase/migrations/20270349960000_ops_budget.sql')
const types = read('lib/database.types.ts')

if (!/export const dynamic = 'force-dynamic'/.test(page)) fail.push('the page is not rendered per request')
if (!/requireAdmin\('admin', \{ staff: 'finance', staffLevel: 'read' \}\)/.test(page)) fail.push('the page is not gated like /admin/money')
if (!/const canEdit = isStaff\(viewer\.webRole\)/.test(page)) fail.push('a Finance reader is shown the edit forms')
if (/#[0-9a-fA-F]{6}\b/.test(page)) fail.push('the page hardcodes a colour')
if (!/Over the limit/.test(page) || !/Not entered/.test(page) || !/Not available/.test(page)) fail.push('over, not entered or not available is not said in words')
if (!/An estimate, from the daily rate/.test(page)) fail.push('the projection is not labelled as an estimate')
if (!/Needs both of you/.test(page) || !/needsBoth\(e\.cents, agreed\)/.test(page)) fail.push('an entry above the agreed limit is not flagged')
if (!/Entering spend is not switched on yet/.test(page)) fail.push('the page does not say entering spend is off when the tables are missing')
if (!/Where these numbers come from/.test(page)) fail.push('the page does not say where numbers come from')

if (!/^'use server'/.test(action)) fail.push('the actions file is not a server action file')
const actions = action.split(/\nexport async function /).slice(1)
if (actions.length !== 4) fail.push(`expected 4 actions, found ${actions.length}`)
for (const body of actions) {
  const name = body.slice(0, body.indexOf('('))
  if (!/await requireAdmin\('admin'\)\n/.test(body)) fail.push(`${name} is not gated to Site Admin and up`)
  if (!/parseInput\(/.test(body)) fail.push(`${name} does not validate its input`)
  if (!/logAdminAction\(\{[^}]*action: [^,]*'ops\.budget\./.test(body)) fail.push(`${name} is not audited`)
}

if (/server-only|createAdminClient/.test(core)) fail.push('the budget rules are not pure')
if (!/CATEGORY_KEYS = \['hosting', 'database', 'ads', 'ai', 'email', 'payments', 'tools', 'other'\]/.test(core)) fail.push('the eight categories changed')
if (!/export function buildBudget/.test(core)) fail.push('no buildBudget')
for (const t of [
  'shows production today: AI live, Ads not available, six categories not entered, nothing as zero',
  'treats a typed zero as entered, and nothing typed as not entered',
  'says over in the numbers when spend passes the limit, and left when it has not',
  'projects only the live categories and takes by-hand amounts as entered',
  'flags an entry above the agreed limit, and nothing when no limit is agreed',
]) if (!coreTest.includes(t)) fail.push(`not tested: ${t}`)

if (!/^import 'server-only'/m.test(io)) fail.push('the loader is not server-only')
if (!/export async function loadBudgetSummary\(/.test(io) || !/export async function loadBudget\(/.test(io)) fail.push('the loader does not export loadBudgetSummary and loadBudget')
const summary = io.slice(io.indexOf('interface BudgetSummary'), io.indexOf('export async function loadBudgetSummary'))
for (const k of ['month', 'spentCents', 'limitCents', 'leftCents', 'overCategories', 'staleCategories', 'available', 'href']) {
  if (!new RegExp(`\\b${k}\\b`).test(summary)) fail.push(`the summary lacks ${k}`)
}
if (!/BUDGET_HREF = '\/admin\/budget'/.test(core)) fail.push('the summary does not point at /admin/budget')
if (!/from\('ai_usage'\)/.test(io) || !/\.range\(/.test(io)) fail.push('AI spend is not read from the usage ledger in pages')
if (!/readAdCostByDay\(/.test(io) || !/export async function readAdCostByDay/.test(read('lib/site-watch/google.ts'))) fail.push('ad spend does not reuse the Site Watch Google read')
if (!/loadMoneySummary\(/.test(io)) fail.push('net after spend does not read loadMoneySummary')
if (!/isMissingTable/.test(io) || !/storage: 'off'/.test(io)) fail.push('a missing table is not told apart from a failed read')
for (const t of ['renders before the migration is applied: storage off, live categories and limits still shown', 'makes AI not available, never a short sum, when the ledger cannot be read', 'say off, and write nothing, while the tables are not there']) {
  if (!ioTest.includes(t)) fail.push(`not tested: ${t}`)
}

if ((studio.match(/id: 'budget', href: '\/admin\/budget', label: 'Budget'/g) ?? []).length !== 1) fail.push('the menu does not carry exactly one Budget row')
if (!/heading: 'Business', leaves: \[[^\]]*\{ leaf: 'budget' \}/.test(studio)) fail.push('Budget is not under the Business group')
if (!/\^\/admin\/budget\$/.test(read('lib/security/member-routes.generated.ts'))) fail.push('the member routes list was not regenerated')

for (const t of ['ops_budget_months', 'ops_budget_entries']) {
  if (!new RegExp(`create table if not exists public\\.${t} `).test(sql)) fail.push(`migration does not create ${t}`)
  if (!new RegExp(`alter table public\\.${t} enable row level security`).test(sql)) fail.push(`${t} ships without RLS`)
  if (!new RegExp(`revoke all on table public\\.${t} from public, anon, authenticated`).test(sql)) fail.push(`${t} is not revoked from anon and authenticated`)
  if (!new RegExp(`^      ${t}: \\{$`, 'm').test(types)) fail.push(`${t} is not in lib/database.types.ts`)
  if (!new RegExp(`^${t}$`, 'm').test(read('scripts/rls-deny-all.txt'))) fail.push(`${t} is not in scripts/rls-deny-all.txt`)
  if (!new RegExp(`^${t}\\s+internal$`, 'm').test(read('scripts/table-grants.txt'))) fail.push(`${t} is not internal in scripts/table-grants.txt`)
}
if (/[—–]/.test(page + sql)) fail.push('page copy or the migration has an em or en dash')
if (fail.length) {
  console.error(`LIVE-3744: ${fail.join('; ')}`)
  process.exit(1)
}
console.log('ok: /admin/budget shows the month by category against its limits, live where it can be and by hand where it cannot')
