// EMAIL-224: with the Email app on, the old Automation page stops drawing the email pieces the app now has (Autopilot,
// the sequence templates and list, Waiting for your OK, the sending inboxes, the Email tabs) and points to Email
// instead. It keeps what Email does not draw (rules, held emails, Enroll from Deals, Frequency's flows). Fails when
// the page draws the old email pieces beside the app again.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const body = read('app/(main)/spaces/[slug]/settings/automation/automation-body.tsx')
const page = read('app/(main)/spaces/[slug]/settings/automation/page.tsx')
const bad = []
if (!/const inApp = await emailAppTakesOver\(slug\)/.test(page) || !/<AutomationBody slug=\{slug\} sequence=\{sequence\} inApp=\{inApp\} \/>/.test(page)) bad.push('the page does not know the app is on')
if (!/envFlag\('EMAIL_HOME_V2_ENABLED'\) && !inApp && <SpaceEmailTabs/.test(page)) bad.push('the old Email tabs still draw')
for (const [what, re] of [
  ['Autopilot', /\{autopilot && !inApp && \(/],
  ['templates and sequences', /\{!inApp && \(<>\s*<section>\s*<SectionHeader title="Start from a template"/],
  ['Waiting for your OK', /\{awaiting\.length > 0 && !inApp && \(/],
  ['sending inboxes', /\{outreachInboxes && !inApp && \(/],
]) if (!re.test(body)) bad.push(`${what} still draws beside the app`)
if (!/Your emails moved to Email/.test(body) || !/\/email\/sequences`/.test(body)) bad.push('no way to Email from here')
if (bad.length) {
  console.error('EMAIL-224: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-224: the Automation page keeps only rules and what Email does not draw')
