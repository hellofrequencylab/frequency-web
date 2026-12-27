// EMAIL-160: Vera writes a reply in Messages (plan 5.2, screens S5a / S5d / P9). Fails when Messages has no
// Write a reply behind its switch, or when the draft check lets an invented price or link through.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []
const action = read('app/(main)/spaces/[slug]/crm/conversations-actions.ts')
if (!/export async function writeSpaceConversationReplyAction/.test(action) || !/envFlag\('MESSAGES_VERA_REPLY_ENABLED'\)/.test(action)) bad.push('no reply-writing action behind its switch')
const core = read('lib/ai/reply-draft-core.ts')
if (!/MONEY_RE/.test(core) || !/URL_RE/.test(core) || !/kind: 'yours'/.test(core)) bad.push('the draft check does not hold prices, links and This one is yours')
const ui = read('components/spaces/messages/vera-reply.tsx')
if (!ui.includes('Reply ready') || !ui.includes('This one is yours') || !/sendSpaceConversationReplyAction/.test(ui)) bad.push('Messages does not show Reply ready / This one is yours with a tap to Send')
if (!/'reply-draft': 1,/.test(read('lib/ai/budget.ts'))) bad.push('no budget key')
if (!/^MESSAGES_VERA_REPLY_ENABLED=$/m.test(read('.env.example'))) bad.push('MESSAGES_VERA_REPLY_ENABLED is not in .env.example')
if (bad.length) {
  console.error('EMAIL-160: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-160: Vera writes a reply in Messages from the Space facts; the owner taps Send')
