// LIVE-4931: a Space whose website wears New World sends its website contact receipt, list welcome and donor gift receipt
// in the New World letter (owner card 2026-12-28), with neutral words in place of the kit's "reads every message and
// replies". Fails when either per-theme map leaves New World out, when the letter cannot take the Space's own lead line,
// or when the contact receipt test still pins New World to the platform note.
import { readFileSync } from 'node:fs'

const bad = []
const read = (f) => readFileSync(f, 'utf8')
const mapOf = (src, name) => src.match(new RegExp(`export const ${name}[^=]*= \\{([\\s\\S]*?)\\n\\}`))?.[1] ?? ''
if (!/^\s+'new-world': newWorld,/m.test(mapOf(read('lib/crm/contact-ack-kits.ts'), 'KIT_CONTACT_ACKS'))) bad.push('the contact receipt map leaves New World out')
if (!/^\s+'new-world': newWorld,/m.test(mapOf(read('lib/billing/kit-gift-receipt.ts'), 'KIT_GIFT_RECEIPTS'))) bad.push('the gift receipt map leaves New World out')
const builder = read('lib/theme/new-world-kit-email.ts')
if (!/^\s+lead\?: string/m.test(builder) || !/facts\.lead \? \{ \.\.\.sp0, lead: facts\.lead \}/.test(builder)) bad.push('the New World letter cannot take the Space\'s own lead line')
if (!/export function newWorldBrand\(/.test(read('lib/theme/kit-letter-dials.ts'))) bad.push('no shared New World dial reader')
if (/theme: 'new-world' \} \} \}\)\)\.toBeNull\(\)/.test(read('lib/crm/contact-ack-themed.test.ts'))) bad.push('contact-ack-themed.test.ts still pins New World to the platform note')
if (bad.length) { console.error('LIVE-4931: ' + bad.join(' | ')); process.exit(1) }
console.log('LIVE-4931 ok: New World sends its contact receipt, list welcome and gift receipt in its own letter')
