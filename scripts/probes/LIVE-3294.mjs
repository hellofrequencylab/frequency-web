// LIVE-3294: every Copper Armory piece can be claimed. The kit's Checkout handed each piece to /market/<id>, which 404s while
// the piece is neither in the Market nor in a published Shop tab, and offers no card on a Space that takes no card payments
// (2026-12-09 theme pass: the ring on a Free Space). A piece the site cannot take a card for is claimed by message instead.
import { readFileSync, existsSync } from 'node:fs'

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const server = read('components/sites/copper-armory-public.tsx')
const site = read('components/sites/copper-armory-site.tsx')
const failures = []
if (!/spacePaymentsVerdict\(space\.id, \{ also: 'space_storefront' \}\)/.test(server)) failures.push('the kit does not read the payments gate the Market page reads')
if (!/payable: cardsOk && \(p\.marketPublished \|\| shopOpen\)/.test(server)) failures.push('a piece is offered a card checkout whose page 404s or takes no card')
if (!/submitContactForm\(\{ slug, name: v\.name, email: v\.email, phone: '', message: `Claim from the website:/.test(site)) failures.push('a claim does not reach the forge through the contact door')
if (!/\{unpaid\.includes\(it\) \? null : <Button block size="sm" href=\{it\.href\}/.test(site)) failures.push('Pay for this piece still shows for a piece that cannot pay by card')
if (!/plans\.length === 0 && cta && \/member\/i\.test\(cta\.label\)/.test(server)) failures.push('the header still says Become a member with nothing to join')
if (failures.length) {
  console.error(failures.map((f) => `✗ ${f}`).join('\n'))
  process.exit(1)
}
console.log('✓ LIVE-3294: every Copper Armory piece can be claimed, by card where the site can take one, else by message to the forge')
