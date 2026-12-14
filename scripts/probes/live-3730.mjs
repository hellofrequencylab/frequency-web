// LIVE-3730: role dashboards on console Today. Consequence measured, from the tree:
//   1. /admin/today renders the viewer's role dashboard above the to-do board;
//   2. the built-in set ships Default, Janitor and COO, with Owner on Janitor and Operations on COO;
//   3. every card in the catalog has a panel, and every panel a catalog entry;
//   4. /admin/dashboards manages them behind requireAdmin and is in the Platform menu.
import { readFileSync, existsSync } from 'node:fs'

const fail = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : (fail.push(`missing ${p}`), ''))
const today = read('app/(main)/admin/today/page.tsx')
const dash = today.indexOf('<RoleDashboard')
if (dash < 0 || dash > today.indexOf('<TodayBoard')) fail.push('Today does not render the role dashboard above the to-dos')
const config = read('lib/dashboards/config.ts')
for (const key of ['default', 'janitor', 'coo']) if (!config.includes(`key: '${key}'`)) fail.push(`no built-in ${key} dashboard`)
if (!/byRole: \{ owner: 'janitor', operations: 'coo' \}/.test(config)) fail.push('Owner/Operations not assigned to Janitor/COO')
if (!/byPerson\[viewer\.profileId\]\) \?\? \(role \?/.test(config)) fail.push('pin does not beat the staff role')
const catalog = [...read('lib/dashboards/cards.ts').matchAll(/\{ key: '([a-z0-9-]+)', label: '[^']+', desc:/g)].map((m) => m[1]).sort()
const panels = [...read('components/dashboards/cards/index.tsx').matchAll(/^\s+'([a-z0-9-]+)': [A-Za-z]+Card,$/gm)].map((m) => m[1]).sort()
if (catalog.join() !== panels.join() || catalog.length < 10) fail.push(`catalog and panels differ: ${catalog} vs ${panels}`)
const admin = read('app/(main)/admin/dashboards/page.tsx')
if (!/requireAdmin\('admin'\)/.test(admin) || !/readDashboardSet\(\)/.test(admin)) fail.push('admin dashboards page missing its gate or read')
const actions = read('app/(main)/admin/dashboards/actions.ts')
if (!/writeDashboardSet\(/.test(actions) || (actions.match(/requireAdmin\('admin'\)/g) ?? []).length < 3) fail.push('admin actions do not save behind the gate')
if (!read('lib/nav/studio.ts').includes("href: '/admin/dashboards'")) fail.push('admin menu has no Dashboards row')
if (fail.length) { console.error('LIVE-3730 FAIL\n- ' + fail.join('\n- ')); process.exit(1) }
console.log('LIVE-3730 ok')
