// EMAIL-099: a website Subscribe form (opted in, no message) is a list signup, not a message. The visitor's receipt
// says they are on the list with a one-click unsubscribe, the owner hears "subscribed", and no pipeline deal opens.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const bad = []

const action = read('app/(main)/spaces/[slug]/contact-form-actions.ts')
if (!/const signup = optIn && !message/.test(action)) bad.push('the contact door does not tell a signup from a message')
if (!action.includes('if (captured && !signup)')) bad.push('a website signup still opens a deal in the pipeline')
const ack = read('lib/crm/contact-ack-email.ts')
if (!ack.includes('You are on the ${space} list')) bad.push('the signup receipt still reads "Thanks for writing"')
if (!read('lib/crm/contact-ack-io.ts').includes('buildSpaceUnsubscribeUrl')) bad.push('the signup receipt has no unsubscribe link')
if (!read('lib/crm/lead-notify.ts').includes('subscribed to ${parts.spaceName}')) bad.push('the owner is still told the subscriber "messaged" them')

if (bad.length) {
  console.error('EMAIL-099 FAIL\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log('EMAIL-099 PASS')
