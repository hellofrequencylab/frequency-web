// LIVE-4984: Health-line card checkout: NMI card fields, a sale on the Space's own NMI account, and a webhook that writes the order, receipt and delivery. Fails until the files and markers below exist.
import { existsSync, readFileSync, readdirSync } from 'node:fs'
const bad = []
function has(path, text) {
  if (path.endsWith('migrations')) return readdirSync(path).some((f) => f.endsWith('.sql') && readFileSync(path + '/' + f, 'utf8').includes(text))
  return existsSync(path) && readFileSync(path, 'utf8').includes(text)
}
if (!has("lib/commerce/providers/nmi.ts", "collectjs")) bad.push("lib/commerce/providers/nmi.ts lacks collectjs")
if (!has("app/api/webhooks/nmi/route.ts", "provider_txn_id")) bad.push("app/api/webhooks/nmi/route.ts lacks provider_txn_id")
if (bad.length) {
  console.error('LIVE-4984: ' + bad.join(' | '))
  process.exit(1)
}
console.log('LIVE-4984: built')
