// LIVE-4173 probe: a ticket can be added to Apple Wallet. Needs a signed .pkpass builder and an Add to Apple
// Wallet button on the ticket page, gated on the Pass Type ID certificate settings.
import { readFileSync, existsSync } from 'node:fs'

const fail = (m) => { console.error(`LIVE-4173: ${m}`); process.exit(1) }
if (!existsSync('lib/wallet/apple.ts')) fail('no Apple Wallet pass builder (lib/wallet/apple.ts)')
const apple = readFileSync('lib/wallet/apple.ts', 'utf8')
if (!/APPLE_PASS_TYPE_ID/.test(apple) || !/manifest\.json/.test(apple) || !/signature/.test(apple)) fail('the .pkpass is not signed with the Pass Type ID certificate')
const page = readFileSync('app/(main)/events/[slug]/ticket/[token]/page.tsx', 'utf8')
if (!/Add to Apple Wallet/.test(page)) fail('the ticket page has no Add to Apple Wallet button')
console.log('LIVE-4173: a ticket adds to Apple Wallet')
