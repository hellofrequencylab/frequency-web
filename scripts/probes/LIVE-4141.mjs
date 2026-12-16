// LIVE-4141 probe: the Frequency Space row stays in the admin rail on the back office's own pages (Projects,
// To-dos, Calendar on the root Space), not only on /admin pages and hq's own pages (ADR-2027: "also shown on
// every admin page"). Before, opening Projects dropped the row, so the way back to hq disappeared.
import { readFileSync } from 'node:fs'

const fail = (m) => { console.error(`LIVE-4141: ${m}`); process.exit(1) }
const src = readFileSync('components/frequency/admin/space-console.tsx', 'utf8')
const root = src.match(/if \(space\.type === 'root'\) \{([\s\S]*?)\n  \}\n/)
if (!root) fail('the root Space branch of the Space console moved; re-check the rail')
if (!/<FrequencyAdminConsole[\s\S]*?rootSlug=\{space\.slug\}[\s\S]*?face=\{\{ slug: FREQUENCY_FACE_SLUG, items: spaceNavItems\(FREQUENCY_FACE_SLUG, false\) \}\}/.test(root[1])) {
  fail('the root Space pages (Projects, To-dos, Calendar) draw the admin rail without the Frequency Space row')
}
console.log('LIVE-4141: the Frequency Space row shows on the back office pages too')
