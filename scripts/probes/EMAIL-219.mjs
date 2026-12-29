// EMAIL-219: Messages lives in the Email app (canvas S5 One inbox, S5a / S5d an open message, P9 one-to-one reply).
// Fails when the app has no Messages address, when a row does not open the conversation in the app, when a reply
// skips the inbox's gated reply actions, when Vera's draft is not a tap to send, or when the rail and the old bare
// Conversations visit do not lead to it.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const route = read('app/(main)/spaces/[slug]/email/[...path]/page.tsx')
const ui = read('components/frequency/email/messages.tsx')
const bad = []
if (!/head === 'messages'/.test(route) || !/<EmailMessageOne slug=\{slug\} id=\{id\} \/>/.test(route)) bad.push('the app has no Messages address')
if (!/inApp \? \(id\) => `\/spaces\/\$\{slug\}\/email\/messages\/\$\{encodeURIComponent\(id\)\}`/.test(read('lib/comms/space-messages.ts'))) bad.push('a row does not open in the app')
if (!/getWorkspaceThread\(id, \{ spaceId \}\)/.test(read('lib/spaces/email-messages.ts')) || !/!m\.isInternal/.test(read('lib/spaces/email-messages.ts'))) bad.push('the thread is not pinned to the Space or shows private notes')
if (!/sendSpaceConversationReplyAction\(slug, \{ conversationId: thread\.id, body: words \}\)/.test(ui) || !/sendSpaceLiveChatReplyAction\(slug,/.test(ui)) bad.push('a reply skips the gated reply actions')
if (!/Vera drafted a reply/.test(ui) || !/This one is yours/.test(ui) || !/You are all caught up/.test(ui)) bad.push('S5a / S5c / S5d states are missing')
if (!/spaceFunctionAccessLive\(space, 'inbox'/.test(read('app/(main)/spaces/[slug]/email/_routes/messages.tsx'))) bad.push('Messages opens without the inbox gate')
if (!/key: 'conversations', label: '(?:Conversations|Messages)', icon: 'chat', href: \(s\) => `\/spaces\/\$\{s\}\/email\/messages`/.test(read('components/frequency/email/frame.tsx'))) bad.push('the rail still opens the old inbox')
if (!/redirect\(`\/spaces\/\$\{space\.slug\}\/email\/messages`\)/.test(read('app/(main)/spaces/[slug]/crm/conversations/page.tsx'))) bad.push('the old bare Conversations visit does not open the app')
if (!read('lib/comms/messages-core.test.ts').includes('EMAIL-219')) bad.push('the EMAIL-219 test is missing')
if (bad.length) {
  console.error('EMAIL-219: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-219: Messages and one-to-one replies open in the Email app')
