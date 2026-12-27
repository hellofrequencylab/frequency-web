// EMAIL-154: Space campaigns send from a marketing-only sender, not the sign-in/receipt sender. Fails when the
// campaign path falls back to EMAIL_FROM directly, the helper does not read EMAIL_MARKETING_FROM first, or the
// switch is missing from .env.example.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const email = read('lib/spaces/email.ts')
const bad = []
if (!/const fallbackFrom = spaceCampaignFallbackFrom\(\)/.test(email)) bad.push('Space campaigns still fall back to EMAIL_FROM')
if (!/envStringOrNull\('EMAIL_MARKETING_FROM'\) \?\? envString\('EMAIL_FROM'/.test(email)) bad.push('helper does not prefer EMAIL_MARKETING_FROM')
if (!/^EMAIL_MARKETING_FROM=$/m.test(read('.env.example'))) bad.push('EMAIL_MARKETING_FROM missing from .env.example')
if (!read('lib/spaces/email.test.ts').includes('EMAIL-154')) bad.push('the EMAIL-154 test is missing')
const send = read('lib/email-studio/send.ts')
if (!/\? campaignConversationFrom\(/.test(send)) bad.push('conversation-mode campaigns still send from the 1:1 subdomain')
if (!read('lib/email-studio/send.test.ts').includes('EMAIL-154')) bad.push('the EMAIL-154 campaign test is missing')
if (bad.length) {
  console.error('EMAIL-154: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-154: Space campaigns use the marketing sender, apart from sign-in and receipts')
