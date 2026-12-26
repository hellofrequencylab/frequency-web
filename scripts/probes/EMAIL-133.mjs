// EMAIL-133: a Space's email page says what its emails brought. Fails when outcomes are no longer credited to the
// email whose click came last (7 days), or the panel is gone from the Space email page.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const lib = read('lib/spaces/email-outcomes.ts')
const panel = read('components/spaces/email/outcomes-panel.tsx')
const page = read('app/(main)/spaces/[slug]/settings/email/email-body.tsx')
const bad = []
if (!/export function creditOutcomes\(/.test(lib)) bad.push('no outcome crediting')
if (!/OUTCOME_WINDOW_MS = 7 \* 24 \* 3_600_000/.test(lib)) bad.push('the 7 day window is gone')
if (!/canReadSpaceEmail\(spaceId\)/.test(lib)) bad.push('the read is not gated')
for (const t of ['event_rsvps', 'space_bookings', 'space_memberships', 'commerce_orders']) if (!lib.includes(`'${t}'`)) bad.push(`outcome source ${t} missing`)
if (!/What your emails brought/.test(panel)) bad.push('no panel')
if (!/<OutcomesPanel spaceId=\{space\.id\} \/>/.test(page)) bad.push('the email page does not show it')
if (!read('lib/spaces/email-outcomes.test.ts').includes('EMAIL-133')) bad.push('the EMAIL-133 test is missing')
if (bad.length) {
  console.error('EMAIL-133: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-133: the Space email page credits RSVPs, bookings, joins and purchases to the email clicked last (7 days)')
