// LIVE-4285: the public Co-Work theme gets its eleven emails: Meld's build with the Space's name as the masthead, neutral
// words and no Meld lockup, listed in the email samples and used for a Co-Work Space's contact receipt.
import { readFileSync, existsSync } from 'node:fs'

const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const mail = read('lib/theme/cowork-kit-email.ts')
const catalog = read('lib/email-samples/catalog.ts')
const ack = read('lib/crm/contact-ack-themed.ts')
const fails = []
if (!/export function coworkKitEmail/.test(mail)) fails.push('no Co-Work emails')
const code = mail.split('\n').filter((l) => !l.trimStart().startsWith('//') && !l.trimStart().startsWith('/**')).join('\n')
if (/meld|lockup\.png|business branch/i.test(code)) fails.push('the Co-Work emails carry Meld')
if (!/COWORK_EMAIL_TYPES\.map/.test(catalog)) fails.push('the Co-Work emails are not in the samples')
if (!/theme === 'cowork'[\s\S]*coworkKitEmail\('welcome'/.test(ack)) fails.push('a Co-Work Space receipt is not in its own letter')
if (fails.length) {
  console.error('LIVE-4285 not done:\n  ' + fails.join('\n  '))
  process.exit(1)
}
console.log('LIVE-4285: Co-Work has its eleven emails')
