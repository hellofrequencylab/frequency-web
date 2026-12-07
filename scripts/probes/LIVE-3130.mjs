// LIVE-3130: the public Frequency Store product page wears the Marketplace listing page (gallery,
// sticky buy panel with the Store's no-fee money note), keeps its JSON-LD and is never stamped.
import { existsSync, readFileSync } from 'node:fs'

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const failures = []
const page = read('app/(public)/store/[id]/page.tsx')
const body = read('components/frequency/members/marketplace/store-product.tsx')
if (!/<FqListingPage/.test(body)) failures.push('the Store product page is not on the listing template')
if (!/<FqMoneyNote[^>]*\bstore\b/.test(body)) failures.push('no Store money note (no marketplace fee)')
if (!/<JsonLd/.test(page) || !/productSchema\(/.test(page)) failures.push('the Product JSON-LD is gone')
if (/entryPoint/.test(page)) failures.push('the Store page passes a discovery entry point')
if (/href:\s*['"]\/store['"]/.test(body)) failures.push('a link sends signed-out readers to the members-only /store index')
if (failures.length) {
  console.error('LIVE-3130: ' + failures.join('; '))
  process.exit(1)
}
console.log('ok: Store product page wears the listing redesign')
