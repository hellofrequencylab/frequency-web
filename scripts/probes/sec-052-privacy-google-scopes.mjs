// SEC-052: Google OAuth verification compares the privacy policy with the scopes the app asks for.
// The policy said "We do not access your email, calendar, or any other Google data" while the
// Google client requests calendar.events (calendar sync) and webmasters.readonly (Search Console),
// so verification of the calendar app would be refused. Fails while the policy denies calendar
// access or leaves out a requested scope.
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const page = existsSync('app/privacy/page.tsx') ? readFileSync('app/privacy/page.tsx', 'utf8') : ''
if (/do not access your email, calendar/.test(page)) bad.push('the privacy policy still says Frequency never accesses your calendar')
for (const scope of ['contacts.readonly', 'calendar.events', 'webmasters.readonly']) {
  if (!page.includes(`(${scope})`)) bad.push(`the privacy policy does not name the ${scope} scope`)
}
if (!/api-services-user-data-policy/.test(page)) bad.push('the Limited Use statement is gone')

if (bad.length) {
  console.error('SEC-052 FAIL:\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log('SEC-052 ok: the privacy policy names every Google scope the app requests')
