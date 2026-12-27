// EMAIL-159: one inbox (plan 5.1, screens S5 / S5b / S5c). Fails when the Conversations page has no Messages list
// behind its switch, or when the list cannot tell a site chat or a contact form from an email reply.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []
const page = read('app/(main)/spaces/[slug]/crm/conversations/page.tsx')
if (!/envFlag\('MESSAGES_UNIFIED_ENABLED'\) && bare/.test(page) || !/<MessagesList rows=\{messages\}/.test(page)) bad.push('no Messages list behind its switch')
const core = read('lib/comms/messages-core.ts')
for (const l of ['Email reply', 'Site chat', 'Contact form', 'Booking']) if (!core.includes(`'${l}'`)) bad.push(`no ${l} chip`)
if (!/source: typeof r\.metadata\?\.relay_source === 'string'/.test(read('lib/comms/workspace.ts'))) bad.push('the list row does not carry its source')
if (!/^MESSAGES_UNIFIED_ENABLED=$/m.test(read('.env.example'))) bad.push('MESSAGES_UNIFIED_ENABLED is not in .env.example')
if (!read('lib/comms/messages-core.test.ts').includes('EMAIL-159')) bad.push('the EMAIL-159 test is missing')
if (bad.length) {
  console.error('EMAIL-159: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-159: one Messages list with source chips, behind its switch')
