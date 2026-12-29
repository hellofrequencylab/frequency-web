// EMAIL-226: on an event hosted by a Space whose Email app is on, "Message everyone" sends email through the one
// writer (guest list already picked) instead of the old composer's email chip. Fails when the door goes or the
// old email chip comes back on for those events.
import { readFileSync } from 'node:fs'
const s = readFileSync('app/(main)/events/[slug]/manage/broadcast-section.tsx', 'utf8')
const bad = []
if (!/if \(space\?\.slug && \(await emailAppTakesOver\(space\.slug\)\)\)/.test(s)) bad.push('no Email app check')
if (!/writeHref: emailWriteHref\(space\.slug, \{ to: `event:\$\{eventId\}` \}\)/.test(s)) bad.push('the door does not open the writer with the guests picked')
if (!/enabled: false,\s*note: `Email the guests from/.test(s)) bad.push('the old email chip still sends')
if (!/<Link href=\{emailLane\.writeHref\}>Write the email<\/Link>/.test(s)) bad.push('no Write the email button')
if (bad.length) {
  console.error('EMAIL-226: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-226: event guests are emailed from the one writer when the Space Email app is on')
