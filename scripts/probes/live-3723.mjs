// LIVE-3723: the Team page opens as a team dashboard: a connection map, how the team is wired, and who needs
// support this week, above lighter photo cards.
// Consequence measured, from the tree:
//   1. the page draws the connection map from the board's pairs, and the Human Design and element read of the team;
//   2. it lists who needs support this week (birthdays, overdue work, heavy loads, missing charts, no account);
//   3. each card leads with a large photo and no longer repeats the to-do and project lists the profile holds.
import { readFileSync, existsSync } from 'node:fs'

const fail = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : (fail.push(`missing ${p}`), ''))
const page = read('app/(main)/admin/team/page.tsx')
if (!/<ConnectionMap map=/.test(page) || !/connectionMap\(board\.cards, board\.pairs\)/.test(page)) fail.push('no connection map')
if (!/teamWiring\(/.test(page) || !/How the team is wired/.test(page)) fail.push('no team wiring read')
if (!/supportThisWeek\(/.test(page) || !/Support this week/.test(page)) fail.push('no support this week')
if (/Next to-dos/.test(page)) fail.push('cards still repeat the to-do list')
if (!/size="xl" ring/.test(page)) fail.push('cards lack a large photo')
const dash = read('lib/team/dashboard.ts')
for (const k of ["'birthday'", "'overdue'", "'load'", "'chart'", "'account'"]) if (!dash.includes(k)) fail.push(`support this week lacks ${k}`)
if (/#[0-9a-fA-F]{6}\b/.test(read('components/team/connection-map.tsx'))) fail.push('map hardcodes hex')
if (fail.length) {
  console.error(`LIVE-3723: ${fail.join('; ')}`)
  process.exit(1)
}
console.log('ok: Team opens as a team dashboard')
