// LIVE-3190: the welcome email's "Bring a friend along" link opened /codes directly. /codes is not in the
// proxy's sign-in list, so a signed-out reader (the email opened on another device) was sent to the home
// page by the (main) layout. The link now goes through the sign-in door with next=/codes, which lands a
// signed-in reader on /codes and walks a signed-out one through sign-in first.
import { readFileSync } from 'node:fs'

const bad = []
const email = readFileSync('lib/email.ts', 'utf8')
const start = email.indexOf('function welcomeHtml(')
const end = email.indexOf('// Invite ─', start)
const welcome = email.slice(start, end)
if (start < 0 || end < 0) bad.push('the welcome email templates were not found')
if (/\$\{BASE_URL\}\/codes/.test(welcome)) bad.push('the welcome email still links straight to /codes')
if (!/const MY_CODE_URL = `\$\{BASE_URL\}\/sign-in\?next=\/codes`/.test(email)) bad.push('there is no sign-in door to /codes')
if ((welcome.match(/\$\{MY_CODE_URL\}/g) ?? []).length < 2) bad.push('the HTML and text parts do not both use the sign-in door')
if (/—/.test(welcome)) bad.push('the welcome copy carries an em dash')
const page = readFileSync('app/sign-in/page.tsx', 'utf8')
if (!/if \(user\) redirect\(nextTarget \|\| '\/feed'\)/.test(page)) bad.push('a signed-in reader is no longer sent on to next by /sign-in')
if (bad.length) {
  console.error('LIVE-3190: ' + bad.join('; '))
  process.exit(1)
}
console.log('LIVE-3190: the welcome email reaches My Code whether or not the reader is signed in')
