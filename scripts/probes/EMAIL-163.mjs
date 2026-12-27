// EMAIL-163: the phone email writer (plan 4.1 + 4.4, screens P3 / P6). Fails when the Space email writer has no
// phone shell behind its switch, or when sending has no 10 second undo.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []
if (!/phoneWriter=\{envFlag\('EMAIL_EDITOR_V2_ENABLED'\)\}/.test(read('app/(main)/spaces/[slug]/settings/email/email-body.tsx'))) bad.push('the writer has no phone shell behind its switch')
if (!/max-width: 767px/.test(read('components/spaces/email/writer-switch.tsx'))) bad.push('the phone shell is not limited to phones')
const core = read('lib/spaces/email-writer-core.ts')
if (!/export const UNDO_SECONDS = 10/.test(core) || !/export function finalButtonLabel/.test(core)) bad.push('no 10 second undo or plain last button')
const ui = read('components/spaces/email/phone-writer.tsx')
for (const w of ['Templates', 'Checks', 'Review and send', 'Undo', 'Send me a test']) if (!ui.includes(w)) bad.push(`no ${w}`)
if (!/^EMAIL_EDITOR_V2_ENABLED=$/m.test(read('.env.example'))) bad.push('EMAIL_EDITOR_V2_ENABLED is not in .env.example')
if (bad.length) {
  console.error('EMAIL-163: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-163: phone email writer with checks, review and a 10 second undo, behind its switch')
