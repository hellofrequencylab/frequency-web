// EMAIL-197: Results in the Email app are the canvas D8 / P8, with each email's own results.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const fail = (m) => {
  console.error(`EMAIL-197: ${m}`)
  process.exit(1)
}
const screen = read('components/frequency/email/results.tsx')
for (const s of ['Signed up, joined or bought', 'What it brought', 'Where people clicked', 'Did not click', 'We do not lead with opens.', 'No clicks yet']) if (!screen.includes(s)) fail(`Results lacks ${s}`)
if (!read('app/(main)/spaces/[slug]/email/_routes/results.tsx').includes('<EmailResultScreen') || !read('app/(main)/spaces/[slug]/email/[...path]/page.tsx').includes("head === 'results'")) fail('no one-email results route')
if (!read('lib/spaces/email-analytics.ts').includes("export async function oneCampaignLedger(")) fail('no gated one-email ledger read')
if (!/new Set<EmailAppTab>\(\[[^\]]*'results'/.test(read('lib/spaces/email-app-core.ts'))) fail('the nav still opens the old Results view')
console.log('EMAIL-197: Results are the canvas D8 / P8 in the Email app')
