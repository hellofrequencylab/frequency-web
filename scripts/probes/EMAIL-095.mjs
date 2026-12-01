// EMAIL-095: the automated first-touch and plan emails read right for a local launch.
// Static check of the shipped copy: each line below was a defect a member or Space owner received.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const bad = []

const email = read('lib/email.ts')
if (email.includes('invited you to join The Quest')) bad.push('the scan invite still invites a stranger to "The Quest"')
if (email.includes('Open your feed')) bad.push('the welcome button still opens an empty feed instead of events')
if (!email.includes("preheader: 'Groups and events near you, and one easy place to start.'")) bad.push('the welcome has no preheader')
if (email.includes('You’re ${label.toLowerCase()}')) bad.push('the credential still renders "You\'re attended"')
if (email.includes("Here's what's happening in your community this week.")) bad.push('the digest still uses community as filler')
if (!email.includes("preheader: `What's happening in ${regionName} over the next seven days.`")) bad.push('the This week email has no preheader')
for (const b of ['Manage your spot', 'Set up your account', 'Add this ticket to an account', 'Leave a review']) {
  if (email.includes(`emailButton(\`${b}\``)) bad.push(`"${b}" is still a second button`)
}

if (read('lib/billing/subscription-receipt.ts').includes('It renews on February 1, 2028')) bad.push('the plan receipt still types the renewal date')
if (/the crew/i.test(read('lib/billing/renewal-notice-email.ts'))) bad.push('renewal notices still say "the crew"')
if (!read('lib/billing/trial-ending-email.ts').includes('parts.amountLabel')) bad.push('the trial-ending notice names no amount')
if (read('lib/launch/launched-email.ts').includes('Most people never get this far')) bad.push('the launched email still makes an invented claim')
const waitlist = read('lib/events/waitlist-notify.ts')
if (waitlist.includes('${p.recipientName}, ${PROMOTED_SEAT_LINE}') || waitlist.includes("${escapeHtml(p.recipientName)}, ${escapeHtml(PROMOTED_SEAT_LINE)}")) bad.push('the waitlist email still renders "Hi Sam, A spot"')
if (!read('lib/marketing/operator-emails.ts').includes('preheader: lines[0]')) bad.push('owner onboarding emails have no preheader')

if (bad.length) {
  console.error('EMAIL-095 FAIL\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log('EMAIL-095 PASS')
