// EMAIL-180 (screen D9): Settings are cards two to a row, Look shows a small mail in the Space colors, staff on the
// root Space see the sending inboxes, and Safety marks each rule always on with the Space switch inside it.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []
const ui = read('components/spaces/email/email-settings.tsx')
const page = read('app/(main)/spaces/[slug]/settings/email/page.tsx')
if (!/lg:grid-cols-2/.test(ui)) bad.push('not cards two to a row')
if (!/colors\.primary/.test(ui) || !/colors=\{spaceEmailColors\(space\)\}/.test(page)) bad.push('Look has no preview in the Space colors')
if (!/<OutreachInboxes/.test(ui) || !/Sending inboxes/.test(ui)) bad.push('no Sending inboxes card')
const settings = page.slice(page.indexOf("view === 'settings'"), page.indexOf("view === 'home'"))
if (!/CREATOR_CALL_SPACE_SLUG && space\.type === 'root' && \(await isPlatformStaff\(\)\)/.test(settings)) bad.push('inboxes are not staff on the root Space only')
const safety = ui.slice(ui.indexOf('email-safety'))
if (!/Always on/.test(safety) || !/<EmailOffSwitch/.test(safety)) bad.push('Safety does not hold always on and the Space switch')
if (bad.length) {
  console.error('EMAIL-180: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-180: Settings follow D9')
