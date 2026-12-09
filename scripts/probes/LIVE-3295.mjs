// LIVE-3295: a visitor who writes in, or joins the list, on a Copper Armory or Jack Up the Vibe page gets the receipt in
// that kit's own letter. Before, both kits' letters existed only in the samples catalog; every live receipt was the
// platform note (2026-12-09 theme pass).
import { readFileSync, existsSync } from 'node:fs'

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const themed = read('lib/crm/contact-ack-themed.ts')
const io = read('lib/crm/contact-ack-io.ts')
const door = read('app/(main)/spaces/[slug]/contact-form-actions.ts')
const failures = []
if (!/copperArmoryKitEmail\('inquiry'/.test(themed) || !/copperArmoryKitEmail\('welcome'/.test(themed)) failures.push('the Copper Armory receipt is not its own letter')
if (!/houseKitNoteEmail\(brand/.test(themed) || !/houseKitWelcomeEmail\(brand/.test(themed)) failures.push('the Jack Up the Vibe receipt is not its own letter')
if (!/mayWearTheme\('copper-armory', input\.slug\)/.test(themed) || !/mayWearTheme\('jack-up-the-vibe', input\.slug\)/.test(themed)) failures.push('a private letter could reach a Space that may not wear it')
if (!/const payload = themed \?\? buildContactAckEmail\(/.test(io)) failures.push('the live receipt sender never uses the themed letter')
if (!/preferences: space\.preferences,\s*message: message \|\| null,/.test(door)) failures.push('the contact door does not hand the Space theme to the receipt')
if (failures.length) {
  console.error(failures.map((f) => `✗ ${f}`).join('\n'))
  process.exit(1)
}
console.log('✓ LIVE-3295: Copper Armory and Jack Up the Vibe contact receipts wear their own kit letters')
