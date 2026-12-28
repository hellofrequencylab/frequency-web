// EMAIL-228: emails held by the email check are listed on Email Home's Needs you and fixed on the Email app's
// Autopilot screen (in the kit), not only on the old Automation page. Fails when the read, the Home row, the kit
// section or the fix/stop actions go, or when the old page still draws them while the app is on.
import { readFileSync } from 'node:fs'
const read = (p) => readFileSync(p, 'utf8')
const loader = read('lib/spaces/email-autopilot.ts')
const home = read('lib/spaces/email-home.ts')
const homeUi = read('components/frequency/email/home.tsx')
const ui = read('components/frequency/email/autopilot.tsx')
const old = read('app/(main)/spaces/[slug]/settings/automation/automation-body.tsx')
const bad = []
if (!/listHeldDripEmails\(spaceId\)\.catch\(\(\) => \[\]\)/.test(loader) || !/held: HeldDripEmail\[\]/.test(loader)) bad.push('Autopilot does not read held emails')
if (!/held: held\.length/.test(home) || !/held by the email check`[\s\S]{0,200}href: `\/spaces\/\$\{slug\}\/email\/autopilot#held`/.test(homeUi)) bad.push('Home does not list them')
if (!/id="held"/.test(ui) || !/Held by the email check \(\{rows\.length\}\)/.test(ui)) bad.push('no Held section in the app')
if (!/fixHeldDripEmail\(spaceId, slug, row\.enrollmentId, \{ subject, body \}\)/.test(ui) || !/skipHeldDripEmail\(spaceId, slug, row\.enrollmentId\)/.test(ui)) bad.push('cannot fix or stop')
if (!/disabled=\{pending \|\| check\.blocks\.length > 0\}/.test(ui)) bad.push('Save does not wait for the check')
if (!/\{held\.length > 0 && !inApp && \(/.test(old)) bad.push('the old page still draws them with the app on')
if (bad.length) {
  console.error('EMAIL-228: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-228: held emails show on Email Home and are fixed on the app Autopilot screen')
