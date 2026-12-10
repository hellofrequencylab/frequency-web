#!/usr/bin/env node
// LIVE-3385 (owner 2026-12-09: "Build everything out"). Pins the consequence: the Meld Space's mail wears the export's
// eleven kit letters (email-safe: tables, literal colours, a PNG lockup), they never print a set time or a price, the
// catalog shows all eleven, and the website's contact and signup receipts go out in Meld's own letter.
import { existsSync, readFileSync, statSync } from 'node:fs'

const bad = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const mail = read('lib/theme/meld-kit-email.ts')
if (!/MELD_EMAIL_TYPES = \['booking-confirmation', 'reminder', 'welcome', 'review-request', 'receipt', 'post', 'event', 'order', 'member', 'newsletter', 'inquiry'\]/.test(mail)) bad.push('the eleven Meld letters are not all there')
if (/var\(--/.test(mail)) bad.push('a Meld letter uses a CSS variable a mail client cannot read')
if (/\$\d|\b\d{1,2}(:\d\d)?\s?(am|pm)\b|every week/i.test(mail)) bad.push('a Meld letter prints a price or a set time')
if (!existsSync('public/programs/meld/lockup.png') || statSync('public/programs/meld/lockup.png').size < 1000) bad.push('the lockup PNG for mail is missing')
if (!/MELD_EMAIL_TYPES\.map/.test(read('lib/email-samples/catalog.ts'))) bad.push('the email catalog does not show the Meld letters')
if (!/style\.theme === 'meld' && mayWearTheme\('meld'/.test(read('lib/crm/contact-ack-themed.ts'))) bad.push('Meld contact receipts do not wear the Meld letter')

if (bad.length) {
  console.error(`LIVE-3385 FAIL\n  ${bad.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-3385 ok: the Meld Space\'s mail wears the export\'s eleven letters')
