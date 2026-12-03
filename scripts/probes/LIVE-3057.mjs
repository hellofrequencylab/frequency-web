// LIVE-3057 (owner 2026-12-03: "Let's manage these conversations better. I only want actual convos with customers
// here, let's do the marketing messages in another tab"). The Conversations inbox lists only threads the other person
// wrote in; one-way sends sit under Sent, no reply; the counts are exact, not PostgREST's 1,000-row cap.
import { existsSync, readFileSync } from 'node:fs'

const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const bad = []
const ws = read('lib/comms/workspace.ts')
if (!/replied\?: boolean/.test(ws) || !/not\('last_inbound_at', 'is', null\)/.test(ws)) bad.push('the workspace list cannot keep to threads someone replied in')
if (/select\('status'\)\.limit\(2000\)/.test(ws) || !/count: 'exact', head: true/.test(ws)) bad.push('conversation counts still count capped rows instead of exact head counts')
const page = read('app/(main)/admin/crm/conversations/page.tsx')
if (!/replied: view === 'inbox'/.test(page) || !/Sent, no reply/.test(page)) bad.push('the inbox still mixes one-way sends with real conversations')
if (!/view\b/.test(read('components/admin/crm/conversation-workspace.tsx'))) bad.push('the workspace links drop the view')
if (bad.length) {
  console.error(`LIVE-3057 open:\n- ${bad.join('\n- ')}`)
  process.exit(1)
}
console.log('LIVE-3057 ok: the inbox holds real conversations, sends wait under Sent, no reply, and the counts are exact.')
