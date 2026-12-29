// EMAIL-223: small canvas pieces the Email app still missed. D7d / P10d: a list bigger than a day of sending says
// how many days it would take and offers smaller lists. P2f: swipe a row left on a phone for Duplicate / Delete.
// D9: an outreach inbox reads "Warming up, week N of 4", a paused one says how many bounced against the line, and
// offers the bounced addresses. Fails when any of those goes.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []
const core = read('lib/spaces/email-audiences-core.ts')
if (!/export function bigAudienceNote\(/.test(core) || !/so this would take \$\{days\} days/.test(core) || !/Try one of these instead/.test(read('components/frequency/email/audiences.tsx'))) bad.push('no very large audience note (D7d / P10d)')
if (!/function SwipeRow\(/.test(read('components/frequency/email/emails.tsx')) || !/inert=\{!open\}/.test(read('components/frequency/email/emails.tsx'))) bad.push('no swipe on phone rows (P2f)')
if (!/Warming up, week \$\{week\} of \$\{WARMUP_WEEKS\}/.test(read('lib/spaces/email-settings-core.ts'))) bad.push('the warm-up still counts days')
if (!/over the limit of \$\{per100\} in 100\. Clean the list, then turn it back on\./.test(read('lib/comms/outreach-gmail-core.ts')) || !/export async function readOutreachMailboxBounces/.test(read('lib/comms/outreach-mailboxes.ts')) || !/function Bounced\(/.test(read('components/frequency/email/settings.tsx'))) bad.push('a paused inbox does not show its bounces (D9)')
if (bad.length) {
  console.error('EMAIL-223: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-223: big-list note, phone swipe, warm-up weeks and bounced addresses are drawn')
