// EMAIL-196: the Email app's Emails list is the handoff canvas's D2 / P2, not the old table restyled.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const fail = (m) => {
  console.error(`EMAIL-196: ${m}`)
  process.exit(1)
}
const ui = read('components/frequency/email/emails.tsx')
for (const s of ['className="tbl"', 'card f em-pcard', 'Ask Vera to draft', 'Nothing here yet', 'No emails match', 'className="menu em-rmenu"']) if (!ui.includes(s)) fail(`the Emails screen lacks ${s}`)
if (!read('app/(main)/spaces/[slug]/email/emails/page.tsx').includes('<EmailsScreen')) fail('no Emails route in the app')
if (!/new Set<EmailAppTab>\(\[[^\]]*'emails'/.test(read('lib/spaces/email-app-core.ts'))) fail('the nav still opens the old Emails page')
console.log('EMAIL-196: Emails is the canvas D2 / P2 in the Email app')
