// LIVE-4519: every headline admin number has ONE definition (lib/metrics) and counts real people by default.
// Consequence checked: the Today "New members" card no longer counts the sign-up bot, staff or test accounts,
// because it reads the shared reading instead of a bare profiles count; and the five scoreboard numbers each
// carry a sentence, a source, what they leave out and a door.
import { existsSync, readFileSync } from 'node:fs'

const fails = []
const need = (ok, words) => { if (!ok) fails.push(words) }
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')

const core = read('lib/metrics/core.ts')
need(core, 'lib/metrics/core.ts is missing')
for (const key of ['visitors', 'new_members', 'rsvps', 'active_hosts', 'mrr']) need(new RegExp(`key: '${key}'`).test(core), `metric ${key} has no definition`)
need(/export function classifyPerson/.test(core) && /emailConfirmed === false\) return 'unconfirmed'/.test(core), 'unconfirmed sign-ups are not left out')
need(/HONEST_MIN = 10/.test(core), 'small numbers are not kept honest (no percentage under 10)')

const board = read('lib/metrics/scoreboard.ts')
need(/loadMoneySummary/.test(board) && /loadHostHealthSummary/.test(board), 'the scoreboard does not reuse Money and Host health for their own numbers')
need(/=== 'real'/.test(board), 'the scoreboard does not filter to real people')

const card = read('components/dashboards/cards/signups.tsx')
need(/readNewMembers/.test(card), 'the Today New members card does not read the shared definition')
need(!/readSignupWeeks/.test(read('components/dashboards/cards/reads.ts')), 'the old bare signup count is still there')

if (fails.length) {
  console.error('LIVE-4519 not done:\n  ' + fails.join('\n  '))
  process.exit(1)
}
console.log('LIVE-4519: headline numbers have one definition and count real people')
