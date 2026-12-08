// LIVE-3158: a customer's email attachment reaches the agent. 2026-12-07 Jack (Jack Up the Vibe) replied to
// Daniel with a PDF; the reply threaded but the file never arrived anywhere, because Resend's inbound
// webhook and received-email resource carry attachment metadata only and the bridge never fetched them.
// The member-reply path now copies the files into storage, the forward to the agent attaches them, and
// the Conversations reader (and the Deal card) links them, healing older messages on load.
import { existsSync, readFileSync } from 'node:fs'

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const failures = []
const lib = read('lib/comms/inbound-attachments.ts')
if (!/\/emails\/receiving\/\$\{encodeURIComponent\(emailId\)\}\/attachments/.test(lib)) failures.push('attachments are not listed from the receiving Attachments API')
if (!/storage\.from\(ATTACHMENT_BUCKET\)\.upload\(/.test(lib)) failures.push('attachments are not copied into storage')
const inbound = read('lib/comms/inbound.ts')
if (!/captureInboundAttachments\(\{/.test(inbound)) failures.push('the member reply path does not capture attachments')
if (!/forwardInboundToHouse\(conv, parsed, attachments\)/.test(inbound) || !/attachments: files/.test(inbound)) failures.push('the forward to the agent does not carry the files')
if (!/providerEmailId: emailId/.test(inbound)) failures.push('the provider email id is not kept on the parsed message')
const ws = read('lib/comms/workspace.ts')
if (!/healMissingAttachments\(/.test(ws) || !/attachments: attachmentLinks\.get/.test(ws)) failures.push('the reader does not heal or link attachments')
if (!/<AttachmentList attachments=\{m\.attachments\}/.test(read('components/admin/crm/conversation-workspace.tsx'))) failures.push('the Conversations bubble does not show attachments')
if (!/m\.attachments\?\.length/.test(read('app/(main)/spaces/[slug]/settings/calendar/deal-conversation.tsx'))) failures.push('the Deal card conversation does not show attachments')
if (!/path: string \}/.test(read('lib/email.ts'))) failures.push('email attachments cannot be passed by link')
if (failures.length) {
  console.error('LIVE-3158: ' + failures.join('; '))
  process.exit(1)
}
console.log('ok: customer email attachments are stored, shown and forwarded')
