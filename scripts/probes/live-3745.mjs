// LIVE-3745: the COO has a place to track grants and sponsorships, and year-one goal 4 reads from it.
// Consequence measured, from the tree:
//   1. /admin/grants exists, is gated to Site Admin and up (page AND the save action) and is in the Console
//      menu under Business;
//   2. a grant is a real Deal: the two lanes are registered on the Pipeline, and adding or editing one goes
//      through the Deal actions the board uses, never a second write to crm_deals;
//   3. the rules are pure and tested: both stage sets, the Deal winning a disagreement, deadlines, won
//      counted over year one, and no made-up zero when the Deals cannot be read;
//   4. the page still works before the details table exists, and says so;
//   5. goal 4 reads the pipeline and the goals editor no longer asks for the amount when it does;
//   6. the details table ships RLS on, service role only, and is declared in every contract file.
import { existsSync, readFileSync } from 'node:fs'

const fail = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : (fail.push(`missing ${p}`), ''))
const page = read('app/(main)/admin/grants/page.tsx')
const action = read('app/(main)/admin/grants/actions.ts')
const io = read('lib/ops/grants.ts')
const core = read('lib/ops/grants-core.ts')
const coreTest = read('lib/ops/grants-core.test.ts')
const ioTest = read('lib/ops/grants.test.ts')
const studio = read('lib/nav/studio.ts')
const lanes = read('lib/crm/stage-templates.ts')
const goals = read('lib/ops/goals.ts')
const editor = read('app/(main)/admin/goals/goals-editor.tsx')
const sql = read('supabase/migrations/20270349970000_ops_grant_details.sql')

if (!/await requireAdmin\('admin'\)/.test(page)) fail.push('page is not gated to Site Admin and up')
if (!/force-dynamic/.test(page)) fail.push('page is not dynamic')
if (!/^'use server'/.test(action) || !/await requireAdmin\('admin'\)/.test(action)) fail.push('the save action is not gated to Site Admin and up')
if (!/parseInput\(grantFormSchema/.test(action)) fail.push('the save action does not validate its input')
if (!/logAdminAction\(/.test(action) || !/ops\.grants\.save/.test(action)) fail.push('the save is not audited')
if (!/href: '\/admin\/grants', label: 'Grants and sponsors'/.test(studio)) fail.push('Grants and sponsors is not in the Console menu')
if (!/heading: 'Business', leaves: \[[^\]]*\{ leaf: 'grants' \}/.test(studio)) fail.push('Grants and sponsors is not under the Business group')

for (const lane of ['grant', 'sponsorship']) {
  if (!new RegExp(`id: '${lane}',`).test(lanes)) fail.push(`the ${lane} lane is not registered on the Pipeline`)
}
if (!/import \{ createDeal, moveDeal, updateDeal \} from '\.\.\/crm\/actions'/.test(action)) fail.push('adding a grant does not go through the Deal actions')
for (const fn of ['createDeal(', 'updateDeal(', 'moveDeal(']) if (!action.includes(fn)) fail.push(`the save action never calls ${fn})`)
if (/from\('crm_deals'\)\s*\.(insert|update|upsert|delete)/.test(action + io) || /createAdminClient/.test(action)) fail.push('a second write path to crm_deals exists')
if (!/\.eq\('space_id', rootId\)\.in\('source', GRANT_KINDS\)/.test(io)) fail.push('the loader does not read the two lanes on the platform Space')
if (!/\/admin\/crm\/pipeline\/\$\{deal\.id\}/.test(core)) fail.push('a row does not link to its Deal')

if (/server-only|createAdminClient/.test(core)) fail.push('the rules are not pure')
for (const s of ['Researching', 'Preparing', 'Submitted', 'Awarded', 'Reporting', 'Declined', 'Lead', 'Pitched', 'Negotiating', 'Committed', 'Paid']) {
  if (!new RegExp(`'${s}'`).test(core)) fail.push(`no ${s} stage`)
}
for (const fn of ['effectiveStage', 'buildGrantRows', 'buildDeadlines', 'summarizeGrants', 'groupByStage']) {
  if (!new RegExp(`export function ${fn}\\b`).test(core)) fail.push(`no ${fn}`)
}
for (const t of ['lets the Deal win when the stored stage no longer fits its status', 'counts the awarded amount when there is one, else the amount asked for, and nothing until won', 'flags a deadline only while the thing it is for has not happened', 'lists what is late and what falls in the next 90 days, soonest first', 'counts only what was won inside the year-one window']) {
  if (!coreTest.includes(t)) fail.push(`not tested: ${t}`)
}
for (const t of ['says not available, with no numbers, when the Deals cannot be read', 'still shows each Deal, staged by its status, when the details table is not there yet', 'counts won over year one once it has a start date, and over all time before then']) {
  if (!ioTest.includes(t)) fail.push(`not tested: ${t}`)
}

if (!/export async function loadGrantsSummary/.test(io)) fail.push('no loadGrantsSummary')
for (const k of ['wonCents', 'targetCents', 'pendingCents', 'openCount', 'nextDeadline', 'dueSoonCount', 'available', 'href']) {
  if (!new RegExp(`\\b${k}\\b`).test(core.slice(core.indexOf('export interface GrantsSummary')))) fail.push(`summary lacks ${k}`)
}
if (!/wonCents: null, targetCents, pendingCents: null, openCount: null/.test(io)) fail.push('summary can show a made-up zero')
if (!/isMissingTable/.test(io) || !/'off'/.test(io)) fail.push('a missing details table is not told apart from a failed read')
if (!/Grant details are not switched on yet/.test(page)) fail.push('page does not say details are not switched on when the table is missing')
if (!/Nothing is tracked yet/.test(page) || !/Add a grant/.test(page) || !/Add a sponsor/.test(page)) fail.push('no empty state with the two add buttons')
if (!/readGoalsSettings\(\)/.test(io) || !/\/admin\/goals/.test(page)) fail.push('the fiscal sponsor line is not read from the goals settings or not linked to Goals')
if (!/wonOverLine/.test(page)) fail.push('page does not say what window won is counted over')

if (/const GRANTS_SOURCE: GrantsSource \| null = null/.test(goals) || !/loadGrantsSummary\(\)/.test(goals)) fail.push('goal 4 does not read the grants pipeline')
if (!/grantFromPipeline/.test(editor) || /Entered by hand until the grants pipeline is built/.test(editor)) fail.push('the goals editor still asks for the amount by hand')

const t = 'ops_grant_details'
if (!new RegExp(`create table if not exists public\\.${t} `).test(sql)) fail.push(`migration does not create ${t}`)
if (!/references public\.crm_deals\(id\) on delete cascade/.test(sql)) fail.push(`${t} is not tied to its Deal`)
if (!new RegExp(`alter table public\\.${t} enable row level security`).test(sql)) fail.push(`${t} ships without RLS`)
if (!new RegExp(`revoke all on table public\\.${t} from public, anon, authenticated`).test(sql)) fail.push(`${t} is not revoked from anon and authenticated`)
if (!new RegExp(`^      ${t}: \\{$`, 'm').test(read('lib/database.types.ts'))) fail.push(`${t} is not in lib/database.types.ts`)
if (!new RegExp(`^${t}$`, 'm').test(read('scripts/rls-deny-all.txt'))) fail.push(`${t} is not in scripts/rls-deny-all.txt`)
if (!new RegExp(`^${t}\\s+internal$`, 'm').test(read('scripts/table-grants.txt'))) fail.push(`${t} is not internal in scripts/table-grants.txt`)
if (/[—–]/.test(page + sql)) fail.push('page copy or the migration has an em or en dash')
if (fail.length) {
  console.error(`LIVE-3745: ${fail.join('; ')}`)
  process.exit(1)
}
console.log('ok: /admin/grants tracks each grant and sponsorship as a Deal, and goal 4 reads the won amount from it')
