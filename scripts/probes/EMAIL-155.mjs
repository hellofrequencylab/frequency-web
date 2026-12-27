// EMAIL-155: Email Settings (plan 3.6, screens D9 / D9b / P11). Fails when the Settings view is missing behind
// the Home switch, when turning email off does not ask first, or when the safety rules are not shown.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const page = read('app/(main)/spaces/[slug]/settings/email/page.tsx')
const sw = read('components/spaces/email/email-off-switch.tsx')
const bad = []
if (!/view === 'settings'/.test(page) || !/loadEmailSettings\(/.test(page)) bad.push('no Settings view')
if (!/askConfirm\(turnOffQuestion\(scheduled, sequences\)/.test(sw) || !/setSpaceEmailEnabled\(spaceId, slug, false, false\)/.test(sw)) bad.push('turning email off does not ask first')
if (!/EMAIL_SAFETY_RULES\.map/.test(read('components/spaces/email/email-settings.tsx'))) bad.push('safety rules are not shown')
if (!/label: 'Settings'/.test(read('components/spaces/email/space-email-tabs.tsx'))) bad.push('no Settings tab')
if (!read('lib/spaces/email-settings-core.test.ts').includes('EMAIL-155')) bad.push('the EMAIL-155 test is missing')
if (bad.length) {
  console.error('EMAIL-155: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-155: Settings shows look, sender, safety and a switch that asks first')
