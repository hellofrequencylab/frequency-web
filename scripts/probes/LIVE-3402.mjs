#!/usr/bin/env node
// LIVE-3402 (owner 2026-12-10). Pins the consequence: the eleven Hearts on Fire letters exist, are wired to the Space's contact
// receipts and the samples catalog, and carry none of the export's sample facts.
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const mail = read('lib/theme/hearts-on-fire-kit-email.ts')
for (const t of ['booking-confirmation', 'reminder', 'welcome', 'review-request', 'receipt', 'post', 'event', 'order', 'member', 'newsletter', 'inquiry']) if (!mail.includes(`case '${t}'`)) bad.push(`no ${t} letter`)
const code = mail.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n')
for (const [re, what] of [[/Marco/, 'the sample member'], [/3096 Harding/, 'the sample address'], [/HOF-\d/, 'a sample number'], [/\$\d/, 'a price'], [/Dec \d|Tue,|6:00 PM/, 'a date or time'], [/I heard myself/, 'a made-up quote']]) if (re.test(code)) bad.push(`a letter still carries ${what}`)
if (!/hofKitEmail\('welcome'/.test(read('lib/crm/contact-ack-themed.ts'))) bad.push('the contact receipt does not send the Hearts on Fire letters')
if (!read('lib/email-samples/catalog.ts').includes('HOF_EMAIL_TYPES')) bad.push('the letters are not in the samples catalog')
if (bad.length) {
  console.error(`LIVE-3402 FAIL\n  ${bad.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-3402 ok: the eleven Hearts on Fire letters are wired, with no sample facts')
