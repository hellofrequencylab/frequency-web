// LIVE-3743: the COO and the Janitor have a page for their weekly check-in, and its agenda starts on facts.
// Consequence measured, from the tree:
//   1. /admin/check-in exists, is gated to Site Admin and up (page AND the save action) and is in the
//      Console menu under Business;
//   2. the agenda is a pure, tested function: an item only when its rule fires, each with a sentence, a
//      number and a link; a broken area is "not available" and the rest still shows; a goals slot is left open;
//   3. each area is read through the loader its own page uses, each read fails on its own, and the summary
//      never shows a made-up zero;
//   4. the record is saved per week with its headline numbers frozen, open action items carry over, the
//      save is validated and audited, and the page still renders when the table is not there yet;
//   5. the two tables ship RLS on, service role only, and are declared in every contract file.
import { existsSync, readFileSync } from 'node:fs'

const fail = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : (fail.push(`missing ${p}`), ''))
const page = read('app/(main)/admin/check-in/page.tsx')
const action = read('app/(main)/admin/check-in/actions.ts')
const io = read('lib/ops/check-in.ts')
const core = read('lib/ops/check-in-core.ts')
const test = read('lib/ops/check-in-core.test.ts')
const studio = read('lib/nav/studio.ts')
const sql = read('supabase/migrations/20270349950000_ops_checkins.sql')
const types = read('lib/database.types.ts')

if (!/await requireAdmin\('admin'\)/.test(page)) fail.push('page is not gated to Site Admin and up')
if (!/force-dynamic/.test(page)) fail.push('page is not dynamic')
if (!/^'use server'/.test(action) || !/await requireAdmin\('admin'\)/.test(action)) fail.push('the save action is not gated to Site Admin and up')
if (!/parseInput\(/.test(action)) fail.push('the save action does not validate its input')
if (!/href: '\/admin\/check-in', label: 'Weekly check-in'/.test(studio)) fail.push('Weekly check-in is not in the Console menu')
if (!/heading: 'Business', leaves: \[[^\]]*\{ leaf: 'check-in' \}/.test(studio)) fail.push('Weekly check-in is not under the Business group')

if (/server-only|createAdminClient/.test(core)) fail.push('the agenda rules are not pure')
if (!/export function buildAgenda/.test(core)) fail.push('no buildAgenda')
for (const area of ['money', 'hosts', 'growth', 'pipeline', 'support', 'site', 'team', 'carried', 'goals']) {
  if (!new RegExp(`area\\('${area}'`).test(core)) fail.push(`agenda has no ${area} area`)
}
if (!/goals\?: GoalsAgendaIn \| null/.test(core)) fail.push('no optional goals slot in the agenda input')
if (!/state: 'unavailable'/.test(core) || !/Nothing flagged/.test(page) || !/Not available/.test(page)) fail.push('a quiet or broken area is not said in words')
for (const t of ['says nothing flagged for a quiet week rather than padding', 'makes one broken area not available and still shows the rest', 'gives every item a sentence, a number and a link', 'orders areas by how much they need talking about', 'never touches an item the page did not show']) {
  if (!test.includes(t)) fail.push(`not tested: ${t}`)
}

for (const fn of ['loadMoney', 'loadHostHealth', 'readSiteWatch', 'loadTeamBoard', 'readPayments']) {
  if (!new RegExp(`\\b${fn}\\(`).test(io)) fail.push(`loader does not reuse ${fn}`)
}
if ((io.match(/soft\('/g) ?? []).length < 8) fail.push('agenda reads do not fail one by one')
if (!/export async function loadCheckInSummary/.test(io)) fail.push('no loadCheckInSummary')
for (const k of ['weekStart', 'agendaCount', 'flaggedCount', 'openActionItems', 'lastCheckInWeek', 'available', 'href']) {
  if (!new RegExp(`\\b${k}\\b`).test(core.slice(core.indexOf('export interface CheckInSummary')))) fail.push(`summary lacks ${k}`)
}
if (!/agendaCount: available \? agenda\.agendaCount : null/.test(io) || !/openActionItems: stored\.storage === 'on' \?/.test(io)) fail.push('summary can show a made-up zero')
if (/\blocation\b/.test(io.replace(/\/\/.*$/gm, ''))) fail.push('loader selects events.location')

if (!/isMissingTable/.test(io) || !/storage: 'off'/.test(io)) fail.push('a missing table is not told apart from a failed read')
if (!/Saving check-ins is not switched on yet/.test(page)) fail.push('page does not say saving is not switched on when the table is missing')
if (!/mergeSnapshot\(/.test(io) || !/if \(isCurrent\) row\.snapshot/.test(io)) fail.push('saving does not freeze the headline numbers for the current week only')
if (!/carriedOver\(/.test(io) || !/planItemChanges\(/.test(io)) fail.push('action items do not carry over or are written unchecked')
if (!/logAdminAction\(/.test(io) || !/ops\.checkin\.save/.test(io)) fail.push('the save is not audited')
if (!/headlineStats\(page\.headline, page\.previous\)/.test(page) || !/Past check-ins/.test(page)) fail.push('page lacks week over week change or the past list')

for (const t of ['ops_checkins', 'ops_checkin_items']) {
  if (!new RegExp(`create table if not exists public\\.${t} `).test(sql)) fail.push(`migration does not create ${t}`)
  if (!new RegExp(`alter table public\\.${t} enable row level security`).test(sql)) fail.push(`${t} ships without RLS`)
  if (!new RegExp(`revoke all on table public\\.${t} from public, anon, authenticated`).test(sql)) fail.push(`${t} is not revoked from anon and authenticated`)
  if (!new RegExp(`^      ${t}: \\{$`, 'm').test(types)) fail.push(`${t} is not in lib/database.types.ts`)
  if (!new RegExp(`^${t}$`, 'm').test(read('scripts/rls-deny-all.txt'))) fail.push(`${t} is not in scripts/rls-deny-all.txt`)
  if (!new RegExp(`^${t}\\s+internal$`, 'm').test(read('scripts/table-grants.txt'))) fail.push(`${t} is not internal in scripts/table-grants.txt`)
}
if (/[—–]/.test(page + sql)) fail.push('page copy or the migration has an em or en dash')
if (fail.length) {
  console.error(`LIVE-3743: ${fail.join('; ')}`)
  process.exit(1)
}
console.log('ok: /admin/check-in builds the weekly agenda from the numbers and keeps the record of each meeting')
