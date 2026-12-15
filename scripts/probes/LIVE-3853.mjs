#!/usr/bin/env node
// LIVE-3853 (owner 2026-12-14: "make sure every element is fully programmed into the theme kit"). Pins the consequence: the Space
// `shearkarma` sends the Shear design system's own eleven letters (lib/theme/shear-kit-email.ts), its contact receipts are the Welcome
// and the Inquiry, and every letter is in the email-sample catalog; the wreath is PNG so every mail client draws it.
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const mail = read('lib/theme/shear-kit-email.ts')
for (const t of ['booking-confirmation', 'reminder', 'welcome', 'review-request', 'receipt', 'post', 'event', 'order', 'member', 'newsletter', 'inquiry']) if (!mail.includes(`'${t}'`)) bad.push(`no ${t} letter`)
if (/var\(--/.test(mail)) bad.push('a letter reads a CSS variable a mail client cannot resolve')
if (!/style\.theme === 'shear' && mayWearTheme\('shear'/.test(read('lib/crm/contact-ack-themed.ts'))) bad.push('contact receipts are not the Shear letters')
if (!/SHEAR_EMAIL_TYPES\.map/.test(read('lib/email-samples/catalog.ts'))) bad.push('the letters are not in the email-sample catalog')
for (const f of ['shear-karma-mark-ink.png', 'shear-karma-mark-sand.png']) if (!existsSync(`public/sites/shear/logo/${f}`)) bad.push(`missing public/sites/shear/logo/${f}`)

if (bad.length) {
  console.error(`LIVE-3853 FAIL\n  ${bad.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-3853 ok: the shearkarma Space sends the Shear design system\'s eleven letters')
