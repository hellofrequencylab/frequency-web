#!/usr/bin/env node
// LIVE-3489 (owner 2026-12-10: "Build this into the frequency theme kits"). Pins the consequence: the Celestial Table Space's
// mail wears the design export's eleven letters (its KitEmails template), email-safe (tables, inline literal colours, a PNG
// badge), with the season's accent, and reaches the Space through the samples catalog and the contact acknowledgement.
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const mail = read('lib/theme/celestial-table-kit-email.ts')
for (const t of ['booking-confirmation', 'reminder', 'welcome', 'review-request', 'receipt', 'post', 'event', 'order', 'member', 'newsletter', 'inquiry']) if (!mail.includes(`'${t}'`)) bad.push(`no ${t} letter`)
if (!/winter: \{ accent: '#2F3A63'/.test(mail)) bad.push('the letters do not carry the season accent')
if (!mail.includes('celestial-table-badge-open.png') || !existsSync('public/sites/celestial-table/logos/celestial-table-badge-open.png')) bad.push('no PNG badge for mail clients')
if (/var\(--/.test(mail)) bad.push('a letter reads a CSS variable a mail client cannot resolve')
if (!read('lib/email-samples/catalog.ts').includes('CT_EMAIL_TYPES.map')) bad.push('the letters are not in the samples catalog')
if (!/style\.theme === 'celestial-table'/.test(read('lib/crm/contact-ack-themed.ts'))) bad.push('the contact acknowledgement does not wear the theme')

if (bad.length) {
  console.error(`LIVE-3489 FAIL\n  ${bad.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-3489 ok: the Celestial Table Space\'s mail wears the export\'s eleven letters')
