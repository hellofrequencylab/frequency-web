// LIVE-3746: three small COO tools. A decision is logged, not lost in chat. Every outside service and who
// can get into it is on one page. The support page shows how fast a ticket gets a reply.
// Consequence measured, from the tree:
//   1. DECISIONS. /admin/decisions exists, renders per request, is Site Admin and up, prints the three levels
//      and is in the Console menu under Business. A level 2 decision needs two names, a level 1 amount above
//      the agreed spending limit is called a level 2 decision, and there is no delete: reversing writes only
//      the status and the reversal columns.
//   2. VENDORS. /admin/vendors exists behind the same gate and menu group. It flags a service fewer than two
//      people can get into, renewals, stale reviews and a person who left the Team. It refuses a secret on
//      the server and says never to store one on the form. The usual list is proven from the repo and is
//      added only by a button.
//   3. SUPPORT. The support page shows the response-time block. First reply is derived from the message
//      thread (no migration for it), the target is 24 hours, and a failed read is not available, not 0.
//   4. Each loader returns its dashboard-card summary with null numbers before its table exists, and the two
//      tables ship RLS on, service role only, declared in every contract file.
import { existsSync, readFileSync } from 'node:fs'

const fail = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : (fail.push(`missing ${p}`), ''))
const studio = read('lib/nav/studio.ts')
const routes = read('lib/security/member-routes.generated.ts')
const sql = read('supabase/migrations/20270349980000_ops_decisions_vendors.sql')
const types = read('lib/database.types.ts')
const ioTest = read('lib/ops/decisions-vendors.test.ts')

function gatedPage(route, leaf, label) {
  const page = read(`app/(main)/admin/${route}/page.tsx`)
  const action = read(`app/(main)/admin/${route}/actions.ts`)
  if (!/export const dynamic = 'force-dynamic'/.test(page)) fail.push(`/admin/${route} is not rendered per request`)
  if (!/await requireAdmin\('admin'\)\n/.test(page)) fail.push(`/admin/${route} is not gated to Site Admin and up`)
  if (/#[0-9a-fA-F]{6}\b/.test(page)) fail.push(`/admin/${route} hardcodes a colour`)
  if (/[—–]/.test(page)) fail.push(`/admin/${route} copy has an em or en dash`)
  if (!/not switched on yet/.test(page)) fail.push(`/admin/${route} does not say it is not switched on when its table is missing`)
  if (!/How this page works/.test(page)) fail.push(`/admin/${route} does not say how it works`)
  if (!/^'use server'/.test(action)) fail.push(`${route}: the actions file is not a server action file`)
  const actions = action.split(/\nexport async function /).slice(1)
  for (const body of actions) {
    const name = body.slice(0, body.indexOf('('))
    if (!/await requireAdmin\('admin'\)\n/.test(body)) fail.push(`${name} is not gated to Site Admin and up`)
    if (!/parseInput\(/.test(body)) fail.push(`${name} does not parse its input`)
    if (!/logAdminAction\(\{[^}]*action: [^,]*'ops\./.test(body)) fail.push(`${name} is not audited`)
  }
  if ((studio.match(new RegExp(`id: '${leaf}', href: '/admin/${route}', label: '${label}'`, 'g')) ?? []).length !== 1) fail.push(`the menu does not carry exactly one ${label} row`)
  if (!new RegExp(`heading: 'Business', leaves: \\[[^\\]]*\\{ leaf: '${leaf}' \\}`).test(studio)) fail.push(`${label} is not under the Business group`)
  if (!routes.includes(`"^/admin/${route}$"`)) fail.push(`the member routes list lacks /admin/${route}`)
  return { page, action, actions }
}

function summary(file, fn, keys, href) {
  const io = read(file)
  if (!/^import 'server-only'/m.test(io)) fail.push(`${file} is not server-only`)
  if (!new RegExp(`export async function ${fn}\\(`).test(io)) fail.push(`${file} does not export ${fn}`)
  const shape = io.slice(io.lastIndexOf('interface ', io.indexOf(`export async function ${fn}(`)), io.indexOf(`export async function ${fn}(`))
  for (const k of [...keys, 'available', 'href']) if (!new RegExp(`\\b${k}\\b`).test(shape)) fail.push(`${fn} lacks ${k}`)
  if (!read(file.replace('.ts', '-core.ts')).includes(`= '${href}'`)) fail.push(`${fn} does not point at ${href}`)
  return io
}

// 1. Decisions.
const d = gatedPage('decisions', 'decisions', 'Decisions')
const dCore = read('lib/ops/decisions-core.ts')
const dTest = read('lib/ops/decisions-core.test.ts')
const dIo = summary('lib/ops/decisions.ts', 'loadDecisionsSummary', ['waiting', 'waitingLevel2Plus', 'decided30d', 'upForReview'], '/admin/decisions')
if (/server-only|createAdminClient/.test(dCore)) fail.push('the decision rules are not pure')
if (!/DECISION_LEVELS\.map\(\(l\) => \(/.test(d.page) || !/\{l\.rule\}/.test(d.page)) fail.push('the page does not print the three levels with their rule')
for (const words of ['The COO decides alone', 'The COO and the Janitor decide together', "Brought to the Women's Council"]) if (!dCore.includes(words)) fail.push(`the levels lack: ${words}`)
if (!/Above the agreed limit: this is a level 2 decision/.test(d.page) || !/aboveAgreedLimit\(d, agreed\)/.test(d.page)) fail.push('a level 1 amount above the agreed limit is not called a level 2 decision')
if (!/readBudgetSettings/.test(dIo) || /saveBudgetSettings|\.upsert\(/.test(dIo)) fail.push('the agreed limit is not read, read only, through the budget readers')
if (d.actions.length !== 2) fail.push(`expected 2 decision actions (save, reverse), found ${d.actions.length}`)
if (/\.delete\(\)/.test(dIo) || /delete/i.test(d.action.replace(/\/\/.*$/gm, ''))) fail.push('a decision can be deleted')
if (!/const reversal: Row = \{ status: 'reversed', reversed_on: input\.reversedOn, reversed_by: actorId, reversal_note: input\.note \}/.test(dIo)) fail.push('reversing does not write only the reversal beside the original')
for (const t of [
  'refuses a level 2 decision marked decided with one name, and takes it with two',
  'flags a level 1 decision above the limit as a level 2 decision',
  'puts waiting decisions first, the ones that need more than one person on top',
  'logs decided and reversed newest first, and keeps the reversed one in the log',
]) if (!dTest.includes(t)) fail.push(`not tested: ${t}`)
for (const t of ['reverses by adding the reversal beside the original, and never touches what was decided', 'renders the decision log as off, with the Team still listed and no made-up zero in the summary']) if (!ioTest.includes(t)) fail.push(`not tested: ${t}`)

// 2. Vendors.
const v = gatedPage('vendors', 'vendors', 'Vendors and access')
const vCore = read('lib/ops/vendors-core.ts')
const vTest = read('lib/ops/vendors-core.test.ts')
const vIo = summary('lib/ops/vendors.ts', 'loadVendorsSummary', ['active', 'renewals30d', 'singleAccess', 'staleReview', 'monthlyCostCents'], '/admin/vendors')
if (/server-only|createAdminClient/.test(vCore)) fail.push('the vendor rules are not pure')
if (!/Never put a password, a token or a key on this page/.test(v.page)) fail.push('the form does not say never to store a secret')
if (!/refine\(\(v\) => !looksLikeSecret\(v\), NO_SECRETS\)/.test(vCore)) fail.push('a secret is not refused on the server')
if (/password|secret|token|api_key/i.test(sql.replace(/^--.*$/gm, '').replace(/comment on table[^;]*;/g, ''))) fail.push('the vendors table has a column for a secret')
for (const words of ['Only one person can get in', 'Left the Team, still has access', 'Start from the usual list', 'Not reviewed in']) if (!v.page.includes(words)) fail.push(`the page lacks: ${words}`)
if (!/href="\/admin\/budget"/.test(v.page)) fail.push('the monthly cost does not link to Budget')
if (!/<Checkbox name="usual"/.test(v.page) || !/addUsualVendorsAction/.test(v.page)) fail.push('the usual list is not a pick-then-press form')
if (v.actions.length !== 4) fail.push(`expected 4 vendor actions, found ${v.actions.length}`)
if (/\.delete\(\)/.test(vIo)) fail.push('a vendor is deleted rather than archived')
const usual = [...vCore.matchAll(/\{ name: '([^']+)', purpose: [^\n]*evidence: \{ file: '([^']+)', text: '([^']+)' \} \}/g)]
if (usual.length < 12) fail.push(`the usual list has ${usual.length} evidenced services, expected at least 12`)
for (const [, name, file, text] of usual) if (!read(file).includes(text)) fail.push(`${name} is on the usual list but ${text} is not in ${file}`)
for (const t of [
  'only lists a service this codebase can be shown to use',
  'refuses the whole form when any field holds one, and names why',
  'flags a service fewer than two people can get into',
  'notices a person with access who left the Team, and says nothing when the Team is not known',
  'adds up the monthly cost of what is in use, and never counts a missing cost as zero',
]) if (!vTest.includes(t)) fail.push(`not tested: ${t}`)
for (const t of ['adds only the usual vendors that are not there yet, with no owner, access or cost', 'renders the vendor register as off, with no made-up zero in the summary']) if (!ioTest.includes(t)) fail.push(`not tested: ${t}`)

// 3. Support response times.
const support = read('app/(main)/admin/support/page.tsx')
const sCore = read('lib/ops/support-times-core.ts')
const sTest = read('lib/ops/support-times.test.ts')
const sIo = summary('lib/ops/support-times.ts', 'loadSupportTimesSummary', ['open', 'oldestOpenHours', 'medianFirstReplyHours30d', 'overdueFirstReply', 'targetHours'], '/admin/support')
if (!/loadSupportTimes\(\)/.test(support) || !/aria-label="Response times"/.test(support)) fail.push('the support page does not show response times')
if (!/await requireAdmin\('host', \{ staff: 'members' \}\)/.test(support) || !/<FilterBar/.test(support) || !/<SupportTable/.test(support)) fail.push('the support page lost its gate, its filters or its table')
for (const words of ['Open tickets', 'Oldest open ticket', 'First reply, last 30 days', 'Time to resolve, last 30 days', 'Response times are not available right now']) if (!support.includes(words)) fail.push(`the support block lacks: ${words}`)
if (!/FIRST_REPLY_TARGET_HOURS = 24\b/.test(sCore)) fail.push('the first reply target is not 24 hours in code')
if (!/m\.authorKind !== 'staff' \|\| m\.isInternal/.test(sCore)) fail.push('the first reply is not the first public staff message')
if (!/from\('support_ticket_messages'\)/.test(sIo) || /\.(insert|update|upsert|delete)\(/.test(sIo)) fail.push('first reply is not derived, read only, from the message thread')
if (/support_ticket/.test(sql.replace(/^--.*$/gm, ''))) fail.push('the migration changes the support tables, which the derived first reply does not need')
for (const t of [
  'is the earliest staff message the member can see: not an internal note, not Vera',
  'shows production today: nothing open, no reply to time in 90 days, two closed without one',
  'counts an open ticket with no reply past the target, and finds the oldest open one',
  'says not available, with no number, when the tickets cannot be read',
]) if (!sTest.includes(t)) fail.push(`not tested: ${t}`)

// 4. Storage.
for (const [io, name] of [[dIo, 'decisions'], [vIo, 'vendors']]) {
  if (!/isMissingTable/.test(io) || !/storage: 'off'/.test(io)) fail.push(`${name}: a missing table is not told apart from a failed read`)
  if (!/if \(stored\.storage !== 'on'\) return none/.test(io)) fail.push(`${name}: the summary can show a number without its table`)
}
for (const t of ['ops_decisions', 'ops_vendors']) {
  if (!new RegExp(`create table if not exists public\\.${t} `).test(sql)) fail.push(`migration does not create ${t}`)
  if (!new RegExp(`alter table public\\.${t} enable row level security`).test(sql)) fail.push(`${t} ships without RLS`)
  if (!new RegExp(`revoke all on table public\\.${t} from public, anon, authenticated`).test(sql)) fail.push(`${t} is not revoked from anon and authenticated`)
  if (!new RegExp(`^      ${t}: \\{$`, 'm').test(types)) fail.push(`${t} is not in lib/database.types.ts`)
  if (!new RegExp(`^${t}$`, 'm').test(read('scripts/rls-deny-all.txt'))) fail.push(`${t} is not in scripts/rls-deny-all.txt`)
  if (!new RegExp(`^${t}\\s+internal$`, 'm').test(read('scripts/table-grants.txt'))) fail.push(`${t} is not internal in scripts/table-grants.txt`)
  if (!new RegExp(`^${t}\\s+carrier`, 'm').test(read('scripts/rls-deny-surface.txt'))) fail.push(`${t} has no verdict in scripts/rls-deny-surface.txt`)
}
if (/[—–]/.test(sql)) fail.push('the migration has an em or en dash')

if (fail.length) {
  console.error(`LIVE-3746: ${fail.join('; ')}`)
  process.exit(1)
}
console.log('ok: decisions are logged with their level and never deleted, every vendor shows who can get in, and the support page shows its response times')
