// LIVE-3741: a person running operations can see the six year-one outcomes as live numbers, with pace.
// Consequence measured, from the tree:
//   1. /admin/goals exists, is gated to Site Admin and up (no staff domain), and is in the Console menu
//      under Business;
//   2. the loader returns the card shape, reads paid Founding Members and MRR from Money and weekly hosts
//      from Host health, and a source that does not answer gives a null value, never a zero;
//   3. targets default to the COO page's numbers in code and can be overridden; what is entered by hand
//      lives in platform_settings under ops_goals (no migration);
//   4. the save is a server action that re-checks the gate, parses with zod and writes the audit log;
//   5. the grant amount has one swap point for the grants pipeline, and the page says where the amount comes
//      from: by hand while the swap point is empty, the pipeline once it is plugged in (LIVE-3745 plugged it
//      in, which is the change this clause was written to allow; see scripts/probes/live-3745.mjs);
//   6. with no start date the page says year one starts when the COO seat is filled and shows no pace;
//   7. the rules are tested.
import { existsSync, readFileSync, readdirSync } from 'node:fs'

const fail = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : (fail.push(`missing ${p}`), ''))
const page = read('app/(main)/admin/goals/page.tsx')
const editor = read('app/(main)/admin/goals/goals-editor.tsx')
const actions = read('app/(main)/admin/goals/actions.ts')
const io = read('lib/ops/goals.ts')
const core = read('lib/ops/goals-core.ts')
const coreTest = read('lib/ops/goals-core.test.ts')
const ioTest = read('lib/ops/goals.test.ts')
const studio = read('lib/nav/studio.ts')

if (!/await requireAdmin\('admin'\)/.test(page)) fail.push('page is not gated to Site Admin and up only')
if (!/force-dynamic/.test(page)) fail.push('page is not dynamic')
if (!/href: '\/admin\/goals', label: 'Goals'/.test(studio)) fail.push('Goals is not in the Console menu')
if (!/heading: 'Business', leaves: \[[^\]]*\{ leaf: 'goals' \}/.test(studio)) fail.push('Goals is not under the Business group')

if (!/export async function loadGoalsSummary/.test(io)) fail.push('no loadGoalsSummary')
if (!/total: 6/.test(io) || !/href: GOALS_HREF/.test(io) || !/doneCount/.test(io) || !/available/.test(io)) fail.push('summary lacks doneCount, total, available or href')
if (!/GOALS_HREF = '\/admin\/goals'/.test(core)) fail.push('summary href is not /admin/goals')
if (!/loadMoney\(/.test(io) || !/prepaidCount/.test(io) || !/summary\.mrrCents/.test(io)) fail.push('Founding Members and MRR are not read from Money')
if (!/loadHostHealthSummary/.test(io) || !/outsideHostsWeekly/.test(io)) fail.push('weekly hosts are not read from Host health')
if (!/foundingMembers: moneyOk \? [^:]+ : null/.test(io) || !/mrrCents: moneyOk \? [^:]+ : null/.test(io)) fail.push('a money goal can show a made-up zero when Money is not available')
if (!/if \(current === null \|\| !\(target > 0\)\) return null/.test(core)) fail.push('percent is not null for a missing value')

if (!/founding_members: 40,\s*weekly_hosts: 20,\s*mrr: 2_000_000,\s*grant: 2_500_000/.test(core)) fail.push('default targets are not 40 / 20 / $20,000 / $25,000')
if (!/export function effectiveTargets/.test(core)) fail.push('targets cannot be overridden')
if (!/GOALS_SETTINGS_KEY = 'ops_goals'/.test(core) || !/from\('platform_settings'\)/.test(io)) fail.push('hand-entered values are not stored in platform_settings under ops_goals')
if (existsSync('supabase/migrations') && readdirSync('supabase/migrations').some((f) => /ops_goals|goals_targets/.test(f))) fail.push('a migration was added; this feature needs none')

if (!/^'use server'/.test(actions)) fail.push('the save is not a server action')
if (!/await requireAdmin\('admin'\)/.test(actions)) fail.push('the save does not re-check Site Admin')
if (!/parseInput\(goalsPatchSchema/.test(actions)) fail.push('the save does not parse its input with zod')
if (!/logAdminAction\(/.test(actions) || !/ops\.goals\.update/.test(actions)) fail.push('the save is not audited')
if (!/isSafeLink/.test(core) || !/javascript:alert/.test(coreTest)) fail.push('the stored link is not limited to https or a page on this site')

if ((io.match(/const GRANTS_SOURCE: GrantsSource \| null = /g) ?? []).length !== 1 || !/grantPipeline\?:/.test(core)) fail.push('there is no single swap point for the grants pipeline')
const piped = !/const GRANTS_SOURCE: GrantsSource \| null = null/.test(io)
if (!/Entered by hand on this page/.test(core) || !/Won grants and sponsorships, counted on Grants/.test(core)) fail.push('a grant goal does not say where its amount comes from')
if (piped ? !/what has been won on <Link href="\/admin\/grants"/.test(page) || /entered by hand until there is a grants pipeline/.test(page) : !/entered by hand until there is a grants pipeline/.test(page)) fail.push('the page does not say truthfully where the grant amount comes from')
if (!/fiscalSponsorLive === true/.test(core)) fail.push('the grant goal does not need the fiscal sponsor')

if (!/Year one starts when the COO seat is filled/.test(page)) fail.push('the page does not say when year one starts while the seat is open')
if (!/export function neededByNow/.test(core) || !/Needed by now/.test(page)) fail.push('there is no straight-line pace')
if (!/Not available/.test(page) || !/ProgressTrack/.test(page)) fail.push('page lacks the not-available reading or the progress bar')
for (const proves of ['Proof that people pay for Frequency', 'Proof the community grows beyond its founder', 'Proof the business can sustain itself', 'Proof the community side can be funded', 'The governance in place']) {
  if (!core.includes(proves)) fail.push(`missing what a goal proves: ${proves}`)
}
if (!/\/admin\/money/.test(core) || !/\/admin\/hosts/.test(core)) fail.push('goals do not link to the pages behind their numbers')

if (!/never invents a zero for a source that did not answer/.test(coreTest) || !/marks each numeric goal ahead or behind the straight line/.test(coreTest)) fail.push('the rules are not tested')
if (!/says not available, with no numbers, when nothing answers/.test(ioTest) || !/refuses to write over settings it could not read/.test(ioTest)) fail.push('the loader is not tested')
if (/—/.test(page + editor)) fail.push('page copy has an em dash')
if (/#[0-9a-fA-F]{6}\b/.test(page + editor)) fail.push('page has a hardcoded hex colour')
if (fail.length) {
  console.error(`LIVE-3741: ${fail.join('; ')}`)
  process.exit(1)
}
console.log('ok: /admin/goals shows the six year-one outcomes as live numbers with targets and pace')
