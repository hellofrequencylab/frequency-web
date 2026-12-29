// LIVE-4986: Health-line refunds and finder's fee: NMI refunds from the Orders page, monthly Stripe invoice of the Space's health-line finder's fees. Fails until the files and markers below exist.
import { existsSync, readFileSync, readdirSync } from 'node:fs'
const bad = []
function has(path, text) {
  if (path.endsWith('migrations')) return readdirSync(path).some((f) => f.endsWith('.sql') && readFileSync(path + '/' + f, 'utf8').includes(text))
  return existsSync(path) && readFileSync(path, 'utf8').includes(text)
}
if (!has("lib/commerce/providers/finder-invoice.ts", "invoiceHealthLineFees")) bad.push("lib/commerce/providers/finder-invoice.ts lacks invoiceHealthLineFees")
if (!has("lib/commerce/providers/nmi.ts", "refund")) bad.push("lib/commerce/providers/nmi.ts lacks refund")
if (bad.length) {
  console.error('LIVE-4986: ' + bad.join(' | '))
  process.exit(1)
}
console.log('LIVE-4986: built')
