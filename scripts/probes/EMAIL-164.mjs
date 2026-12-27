// EMAIL-164: the desktop email writer (plan 4.3, screens D3 / D5). Fails when the Space email writer has no desktop
// shape behind its switch, when the envelope is not in the email, when the checks do not run beside it, or when
// Review does not say who is left out before the one button.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []
if (!/<DesktopWriter \{\.\.\.props\}/.test(read('components/spaces/email/writer-switch.tsx'))) bad.push('the writer has no desktop shape behind its switch')
const ui = read('components/spaces/email/desktop-writer.tsx')
for (const w of ['From', 'Subject', 'Checks', 'Templates', 'Send me a test', 'Review and send', 'Undo', 'align="drawer"']) if (!ui.includes(w)) bad.push(`desktop writer has no ${w}`)
if (!/useEmailWriter\(/.test(ui) || !/useEmailWriter\(/.test(read('components/spaces/email/phone-writer.tsx'))) bad.push('phone and desktop do not share one writer')
if (!/export function leftOutLine/.test(read('lib/spaces/email-writer-core.ts'))) bad.push('no left-out line')
if (!/leftOutLine\(/.test(read('components/spaces/email/writer-review.tsx'))) bad.push('Review does not say who is left out')
if (bad.length) {
  console.error('EMAIL-164: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-164: desktop email writer with the envelope in the email, live checks and a Review drawer that says who is left out')
