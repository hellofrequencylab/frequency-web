// LIVE-3072 (owner 2026-12-03: "Make it possible to archive messages"). A conversation can be archived from the reader
// and restored from an Archived view; archived threads leave Waiting on you and All conversations; a new message
// reopens them (the inbound path's reopenConversationIfClosed, which this probe also pins).
import { existsSync, readFileSync } from 'node:fs'

const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const bad = []
const btn = read('components/admin/crm/archive-button.tsx')
if (!/status: archived \? 'open' : 'closed'/.test(btn)) bad.push('there is no Archive / Restore control that closes and reopens a thread')
const ws = read('components/admin/crm/conversation-workspace.tsx')
if (!/<ArchiveButton/.test(ws) || !/archivable/.test(ws)) bad.push('the conversation reader has no Archive button')
const page = read('app/(main)/admin/crm/conversations/page.tsx')
if (!/'archived'/.test(page) || !/status: 'closed'/.test(page) || !/r\.status !== 'closed'/.test(page)) bad.push('archived threads still sit in the inbox lists, or there is no Archived view to restore them from')
if (!/currentStatus !== 'closed'/.test(read('lib/comms/conversations.ts'))) bad.push('a new message no longer reopens an archived thread')
if (bad.length) {
  console.error(`LIVE-3072 open:\n- ${bad.join('\n- ')}`)
  process.exit(1)
}
console.log('LIVE-3072 ok: conversations archive from the reader, restore from Archived, and reopen when the person writes again.')
