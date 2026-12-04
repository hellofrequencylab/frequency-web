// LIVE-3066 (owner 2026-12-03: "This is a mess, I don't really understand what everything does, and I have no way to
// access what's waiting on me"). The Conversations tiles are the filter (Waiting on you is one tap away), each row
// says whose turn it is, our own inboxes (tests, notes to self) stay out, and the duplicate chip rows are gone.
import { existsSync, readFileSync } from 'node:fs'

const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const bad = []
const page = read('app/(main)/admin/crm/conversations/page.tsx')
if (!/view=\$\{tab\}/.test(page) || !/'waiting'/.test(page) || !/href=\{tabHref\(/.test(page)) bad.push('the tiles are not links that filter the list (no way to open Waiting on you)')
if (!/isInternalAddress\(/.test(page)) bad.push('threads with our own addresses (tests, notes to self) still show as customers')
if (/SegmentedLinks/.test(page) || !/showScopes=\{false\}/.test(page) || !/showStatusFilters=\{false\}/.test(page)) bad.push('the page still stacks a view switch, scope chips and status chips under the tiles')
if (!/turnLabels/.test(page) || !/Your turn/.test(read('components/admin/crm/conversation-workspace.tsx'))) bad.push('rows still show ticket statuses instead of whose turn it is')
const own = read('lib/comms/internal-addresses.ts')
if (!/split\('\+'\)/.test(own)) bad.push('plus-addressed test inboxes (name+test@) are not recognised as ours')
if (bad.length) {
  console.error(`LIVE-3066 open:\n- ${bad.join('\n- ')}`)
  process.exit(1)
}
console.log('LIVE-3066 ok: the tiles filter, rows say whose turn it is, and our own inboxes stay out.')
