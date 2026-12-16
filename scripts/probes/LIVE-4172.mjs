// LIVE-4172 probe: a ticket can be saved to Google Wallet. The ticket page offers the button whenever Wallet
// is set up, the pass is an EventTicket whose QR is the same ticket URL the door scanner reads, and it names
// no venue.
import { readFileSync, existsSync } from 'node:fs'

const fail = (m) => { console.error(`LIVE-4172: ${m}`); process.exit(1) }
const read = (f) => { if (!existsSync(f)) fail(`${f} is missing`); return readFileSync(f, 'utf8') }

const g = read('lib/wallet/google.ts')
const fn = g.slice(g.indexOf('export function buildGoogleTicketSaveUrl('))
if (fn.length < 50) fail('no Google Wallet ticket builder')
if (!/eventTicketClasses: \[eventTicketClass\], eventTicketObjects: \[eventTicketObject\]/.test(fn)) fail('the pass is not an EventTicket')
if (!/barcode: \{ type: 'QR_CODE', value: ticket\.url/.test(fn)) fail('the Wallet pass QR is not the ticket URL')
if (/\bvenue\b\s*:/.test(fn)) fail('the Wallet pass carries the venue')
const page = read('app/(main)/events/[slug]/ticket/[token]/page.tsx')
if (!/buildGoogleTicketSaveUrl\(\{/.test(page) || !/Add to Google Wallet/.test(page)) fail('the ticket page has no Add to Google Wallet button')
if (!existsSync('lib/wallet/google-ticket.test.ts')) fail('the pass signature is not tested')
console.log('LIVE-4172: a ticket saves to Google Wallet with the same door QR')
