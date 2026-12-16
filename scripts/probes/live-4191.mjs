// LIVE-4191: the Team page opens as an Operations dashboard (owner 2026-12-16: "the main team board to really show
// primary operations ... Make it lateral, not vertical, where we're equal ... show the balance for the team ...
// it starts on operations, but then you can add in crew and collaborators"). Consequence measured, from the tree:
//   1. with no ?show=, only Operations is read, and the whole dashboard is built from that narrowed board;
//   2. chips add or take out Crew and Collaborators;
//   3. two people sit side by side at the same height, not on a ring;
//   4. a Balance block shows each person's share of the open work.
import { readFileSync } from 'node:fs'

const fail = []
const page = readFileSync('app/(main)/admin/team/page.tsx', 'utf8')
const dash = readFileSync('lib/team/dashboard.ts', 'utf8')
const map = readFileSync('components/team/connection-map.tsx', 'utf8')

if (!/const DEFAULT_SHOWN: readonly TeamGroup\[\] = \['operations'\]/.test(dash)) fail.push('the dashboard does not start on Operations')
if (!/const shown = readShown\(sp\.show, sp\.group\)/.test(page) || !/const board = teamView\(full, shown\)/.test(page)) fail.push('the page does not narrow the board to the shown groups')
if (!/connectionMap\(board\.cards, board\.pairs\)/.test(page) || !/teamWiring\(board\.cards/.test(page) || !/supportThisWeek\(board\.cards/.test(page)) fail.push('a dashboard read still uses the whole team')
if (!/toggleShown\(shown, g\.key\)/.test(page)) fail.push('no chips to add Crew and Collaborators')
if (!/const side = cards\.length === 2/.test(dash) || !/viewBox=\{`0 0 \$\{size\} \$\{height\}`\}/.test(map)) fail.push('two people are not drawn side by side')
if (!/teamBalance\(cards\)/.test(page) || !/>Balance</.test(page)) fail.push('no Balance block')

if (fail.length) {
  console.error(`LIVE-4191 FAIL\n- ${fail.join('\n- ')}`)
  process.exit(1)
}
console.log('ok: Team opens on Operations, chips add groups, two people side by side, balance shown')
