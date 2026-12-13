// LIVE-3694: Team under Projects in the platform console. Consequence measured, from the tree:
//   1. /admin/team exists, is admin-gated, and reads the board (to-dos, projects, connections, chemistry);
//   2. a person is on the Team by the governed `team` member tag (registry), holding group + position;
//   3. the rail lists Team under Projects, and the console catalog lists the leaf (gates, menu);
//   4. team chemistry never reads Venus or Mars (owner: no romantic matching on Team).
import { readFileSync, existsSync } from 'node:fs'

const fail = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : (fail.push(`missing ${p}`), ''))
const page = read('app/(main)/admin/team/page.tsx')
if (!/await requireAdmin\('admin'\)/.test(page)) fail.push('/admin/team is not admin-gated')
if (!/loadTeamBoard\(/.test(page)) fail.push('/admin/team does not read the board')
const core = read('lib/team/team-core.ts')
for (const k of ['todos', 'projects', 'spaces', 'worksWith', 'chemistry', 'humanDesign']) if (!core.includes(`${k}:`)) fail.push(`card has no ${k}`)
const pairs = /const WORK_PAIRS[\s\S]*?\n\]/.exec(core)?.[0] ?? ''
if (!pairs) fail.push('no WORK_PAIRS table')
if (/'venus'|'mars'/.test(pairs)) fail.push('team chemistry reads Venus or Mars (romance pairs)')
if (!/key: 'team',[\s\S]{0,400}kind: 'tag'/.test(read('lib/traits/registry.ts'))) fail.push('team tag not registered')
if (!/eq\('astrology_opt_in', true\)/.test(read('lib/team/team.ts'))) fail.push('astrology read without opt-in')
const studio = read('lib/nav/studio.ts')
if (!/id: 'team', href: '\/admin\/team'/.test(studio) || !/\{ leaf: 'plans' \}, \{ leaf: 'team' \}/.test(studio)) fail.push('Team leaf not in the console catalog')
if (!/key: 'plans'[^\n]*children: \[\{ key: 'team'/.test(read('components/frequency/admin/admin-console.tsx'))) fail.push('Team is not under Projects in the rail')
if (fail.length) {
  console.error(`LIVE-3694: ${fail.join('; ')}`)
  process.exit(1)
}
console.log('ok: Team sits under Projects, built on the CRM team tag, with work-only chemistry')
