// LIVE-3747: the COO dashboard on console Today shows the six COO tools, from the loaders their pages read.
// Consequence measured, from the tree:
//   1. each tool has a card in the catalog and a panel under the same key, and the panel reads that tool's
//      own summary loader in lib/ops (so a card and its page cannot disagree);
//   2. a card is gated like its page: Money and Budget need finance read, Host health community write;
//   3. the built-in COO dashboard opens on the scoreboard and lists every new card; Janitor gains Money;
//   4. the scoreboard reads the goals loader (no "Not tracked yet"), links to Goals and is the goals card;
//   5. a number that could not be read prints "Not available", never a zero;
//   6. the weekly check-in's agenda gains a Goals area from the same goals loader, failing on its own;
//   7. the loaders several cards share run once per request (one Stripe read for a whole dashboard).
import { existsSync, readFileSync } from 'node:fs'

const fail = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : (fail.push(`missing ${p}`), ''))
const catalog = read('lib/dashboards/cards.ts')
const index = read('components/dashboards/cards/index.tsx')
const config = read('lib/dashboards/config.ts')

const CARDS = {
  'coo-money': { loader: 'loadMoneySummary', href: 'Open Money', need: "need: { domain: 'finance', level: 'read' }" },
  'coo-hosts': { loader: 'loadHostHealthSummary', href: 'Open Host health', need: "need: { domain: 'community', level: 'write' }" },
  'coo-check-in': { loader: 'loadCheckInSummary', href: "Open this week's check-in", need: null },
  'coo-budget': { loader: 'loadBudgetSummary', href: 'Open Budget', need: "need: { domain: 'finance', level: 'read' }" },
  'coo-grants': { loader: 'loadGrantsSummary', href: 'Open Grants and sponsors', need: null },
}
for (const [key, want] of Object.entries(CARDS)) {
  const line = catalog.split('\n').find((l) => l.includes(`{ key: '${key}', label: '`)) ?? ''
  if (!line) fail.push(`no catalog card ${key}`)
  if (want.need ? !line.includes(want.need) : /need:/.test(line)) fail.push(`${key} is not gated like its page`)
  if (!new RegExp(`^\\s+'${key}': [A-Za-z]+Card,$`, 'm').test(index)) fail.push(`no panel registered for ${key}`)
  const panel = read(`components/dashboards/cards/${key}.tsx`)
  if (!new RegExp(`await ${want.loader}\\(\\)`).test(panel)) fail.push(`${key} does not read ${want.loader}()`)
  if (!panel.includes(want.href)) fail.push(`${key} does not link to its page`)
  if ((panel.match(/<Tile /g) ?? []).length < 1 || /createAdminClient|\.from\('/.test(panel)) fail.push(`${key} is not one Tile over its loader`)
}
for (const key of ['coo-money', 'coo-hosts', 'coo-budget', 'coo-grants']) {
  if (!/NotAvailable|NOT_AVAILABLE/.test(read(`components/dashboards/cards/${key}.tsx`))) fail.push(`${key} has no words for a read that failed`)
}
if (!/NOT_AVAILABLE = 'Not available'/.test(read('components/dashboards/cards/coo-parts.tsx'))) fail.push('the cards do not say "Not available"')
if (/'coo-goals'/.test(catalog + index + config)) fail.push('a second goals card exists beside the scoreboard')

const coo = config.match(/key: 'coo',[\s\S]*?cards: \[([^\]]*)\]/)?.[1] ?? ''
const cooKeys = [...coo.matchAll(/'([a-z0-9-]+)'/g)].map((m) => m[1])
// A teammate's own onboarding card (LIVE-3795) sits first and shows only while they are onboarding.
if (cooKeys.filter((k) => k !== 'my-onboarding')[0] !== 'coo-scoreboard') fail.push('the COO dashboard does not open on the scoreboard')
for (const key of Object.keys(CARDS)) if (!cooKeys.includes(key)) fail.push(`the COO dashboard does not list ${key}`)
const janitor = config.match(/key: 'janitor',[\s\S]*?cards: \[([^\]]*)\]/)?.[1] ?? ''
if (!janitor.includes("'coo-money'")) fail.push('the Janitor dashboard does not list Money')

const board = read('components/dashboards/cards/coo-scoreboard.tsx')
if (!/await loadGoalsSummary\(\)/.test(board)) fail.push('the scoreboard does not read the goals loader')
if (/Not tracked yet|founderSeatsTaken|readOutsideHostsWithRsvps/.test(board)) fail.push('the scoreboard still counts for itself or says not tracked yet')
if (!/href=\{goals\.href\}>Open Goals/.test(board) || !/NOT_AVAILABLE/.test(board)) fail.push('the scoreboard does not link to Goals or has no words for an unread goal')
if (/readOutsideHostsWithRsvps/.test(read('components/dashboards/cards/reads.ts'))) fail.push('the old outside-hosts count is still in the card reads')

const checkIn = read('lib/ops/check-in.ts')
const core = read('lib/ops/check-in-core.ts')
if (!/loadGoalsSummary\(\{ now \}\)/.test(checkIn) || !/soft\('goals', \(\) => readGoals\(now\)\)/.test(checkIn)) fail.push('the weekly agenda does not read the goals, or not on its own')
if (!/^\s+goals,$/m.test(checkIn) || !/goalsAgendaIn\(summary\.goals, summary\.href\)/.test(checkIn)) fail.push('the goals are not handed to the agenda')
if (!/export function goalsAgendaIn/.test(core) || !/status === 'behind'/.test(core)) fail.push('no pure rule for which goals are off track')
if (!/\(await loadTeamBoard\(now\)\)\.board/.test(checkIn)) fail.push('the agenda does not read the board out of what the Team loader returns')
for (const t of ['flags the goals that are behind their pace, by name, with a link to Goals', 'says not available, and still builds the agenda, when the goals read throws']) {
  if (!read('lib/ops/check-in.test.ts').includes(t)) fail.push(`not tested: ${t}`)
}

const clock = read('lib/ops/request-now.ts')
if (!/export const requestNow = cache\(/.test(clock) || !/export function perRequest/.test(clock)) fail.push('no per-request clock and cache')
for (const [file, wrap] of [['money', 'perRequest(readMoney)'], ['goals', 'perRequest((now) => readGoals(now, GRANTS_SOURCE))'], ['grants', 'perRequest(readGrants)']]) {
  if (!read(`lib/ops/${file}.ts`).includes(wrap)) fail.push(`lib/ops/${file}.ts reads again for every card`)
}
for (const file of ['money', 'goals', 'grants', 'budget', 'check-in']) {
  if (!/requestNow\(\)/.test(read(`lib/ops/${file}.ts`))) fail.push(`lib/ops/${file}.ts does not share the request clock`)
}
if (!read('lib/ops/request-now.test.ts').includes('runs a loader once for one instant, however many cards ask')) fail.push('the per-request cache is not tested')
if (!/cache\(async \(\): Promise<HostHealthPage>/.test(read('lib/ops/host-health.ts'))) fail.push('host health is not cached per request')

if (fail.length) {
  console.error(`LIVE-3747: ${fail.join('; ')}`)
  process.exit(1)
}
console.log('ok: the COO dashboard shows money, hosts, goals, the weekly check-in, the budget and grants from their own loaders')
