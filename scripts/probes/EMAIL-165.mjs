// EMAIL-165: the Preview line (plan 4.3, screen D3 envelope). Fails when the writer has no Preview line, when it is
// not saved on the campaign, or when the test send, Send now or the scheduled send leave it out of the email.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []
if (!read('components/spaces/email/desktop-writer.tsx').includes('Preview line')) bad.push('the desktop writer has no Preview line')
if (!/setPreheader/.test(read('components/spaces/email/use-email-writer.ts'))) bad.push('the writer does not keep a Preview line')
const c = read('lib/spaces/campaigns.ts')
if (!/send_error, preheader'/.test(c)) bad.push('campaign reads skip the Preview line')
if (!/patch\.preheader = normalizePreheader/.test(c)) bad.push('saving skips the Preview line')
if ((c.match(/preheader: (normalizePreheader\(input\.preheader\)|existing\.preheader)/g) ?? []).length < 3) bad.push('create, test or Send now skip the Preview line')
if (!/preheader: opts\.preheader/.test(read('lib/spaces/campaign-html.ts'))) bad.push('the render drops the Preview line')
if (!/preheader: row\.preheader/.test(read('lib/spaces/campaigns-send-due.ts'))) bad.push('the scheduled send drops the Preview line')
if (bad.length) {
  console.error('EMAIL-165: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-165: the Preview line is written, saved and sent on test, Send now and schedule')
