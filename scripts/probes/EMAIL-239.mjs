// EMAIL-239: Email settings' "People who left" said "Unsubscribed" for a reply that said no and "Left every Space"
// for a bounce or a staff block, and showed only the newest 20 with no counts. It now names each row by what
// happened and which list the person came from, and draws counts by kind, by list and by month over the whole
// list. Fails while the card still has the old two-word labels or no counts.
import { readFileSync } from 'node:fs'
const ui = readFileSync('components/frequency/email/settings.tsx', 'utf8')
const route = readFileSync('app/(main)/spaces/[slug]/email/_routes/settings.tsx', 'utf8')
const core = readFileSync('lib/spaces/email-left-core.ts', 'utf8')
const bad = []
if (/'Left every Space'/.test(ui)) bad.push('still labels every global row "Left every Space"')
if (!/leftSummary\(/.test(ui)) bad.push('no counts over the list')
if (!/Where they came from/.test(ui) || !/By month/.test(ui)) bad.push('no by-list or by-month view')
if (!/flowweb_declined/.test(core) || !/Said no by reply/.test(core)) bad.push('a reply that said no still reads as an unsubscribe')
if (/listSpaceSuppressions\(space\.id, 20\)/.test(route)) bad.push('reads only the newest 20')
if (bad.length) {
  console.error('EMAIL-239: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-239: People who left names each row, counts it by kind, list and month')
