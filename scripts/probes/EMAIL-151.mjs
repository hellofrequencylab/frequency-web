// EMAIL-151: the one Emails list (plan 3.3, screens D2 / P2). Fails when campaigns and sequence emails are not
// listed together behind the Home switch, when the five filters or the search are missing, or when sent emails
// lose their click count.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const core = read('lib/spaces/email-list-core.ts')
const list = read('components/spaces/email/emails-list.tsx')
const page = read('app/(main)/spaces/[slug]/settings/email/page.tsx')
const bad = []
for (const t of ["'All'", "'Drafts'", "'Scheduled'", "'Sent'", "'In a sequence'"]) if (!core.includes(t)) bad.push(`no ${t} filter`)
if (!/Email \$\{i \+ 1\} of/.test(core)) bad.push('sequence emails are not in the list')
if (!/export async function campaignClicks\(/.test(read('lib/spaces/email-analytics.ts'))) bad.push('no per-campaign clicks')
if (!/view === 'emails'/.test(page) || !/loadEmailList\(/.test(page)) bad.push('the page does not open the list at ?view=emails')
if (!/aria-label="Search emails"/.test(list)) bad.push('no search')
if (!read('lib/spaces/email-list-core.test.ts').includes('EMAIL-151')) bad.push('the EMAIL-151 test is missing')
if (bad.length) {
  console.error('EMAIL-151: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-151: campaigns and sequence emails in one list with filters, search and clicks')
