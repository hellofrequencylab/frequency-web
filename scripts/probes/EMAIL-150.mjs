// EMAIL-150: the Space Email Home (plan 3.1, screens D1 / P1). Fails when a bare visit cannot open Home behind
// its switch, when Home does not lead with start / needs you / coming up / brought / Autopilot, or when a
// named link (edit, list, start, full list) stops opening the writer.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const page = read('app/(main)/spaces/[slug]/settings/email/page.tsx')
const body = read('app/(main)/spaces/[slug]/settings/email/email-body.tsx')
const home = read('components/spaces/email/email-home.tsx')
const starts = read('lib/spaces/email-starts.ts')
const bad = []
if (!/emailHomeView\(envFlag\('EMAIL_HOME_V2_ENABLED'\)/.test(page)) bad.push('the page does not pick Home behind EMAIL_HOME_V2_ENABLED')
for (const t of ['Needs you', 'Coming up', 'What your emails brought', 'Autopilot', 'Or start from', 'What do you want to send first?']) {
  if (!home.includes(t)) bad.push(`Home lacks "${t}"`)
}
if (!/params\.edit, params\.to, params\.new, params\.start, params\.view/.test(starts)) bad.push('a named link no longer opens the writer')
if (!/emailStartDraft\(start, brandName\)/.test(body) || !/id="campaigns"/.test(body)) bad.push('the writer does not take a start or lacks the list anchor')
if (!read('lib/spaces/email-starts.test.ts').includes('EMAIL-150')) bad.push('the EMAIL-150 test is missing')
if (!/EMAIL_HOME_V2_ENABLED=/.test(read('.env.example'))) bad.push('the switch is not listed')
if (bad.length) {
  console.error('EMAIL-150: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-150: a Space Email page opens Home behind its switch; named links still open the writer')
