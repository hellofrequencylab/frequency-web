// LIVE-4985: Health-line Bitcoin checkout: OpenNode invoice on the Space's own account, order written when paid, expired invoices cancel the order. Fails until the files and markers below exist.
import { existsSync, readFileSync, readdirSync } from 'node:fs'
const bad = []
function has(path, text) {
  if (path.endsWith('migrations')) return readdirSync(path).some((f) => f.endsWith('.sql') && readFileSync(path + '/' + f, 'utf8').includes(text))
  return existsSync(path) && readFileSync(path, 'utf8').includes(text)
}
if (!has("lib/commerce/providers/opennode.ts", "createCharge")) bad.push("lib/commerce/providers/opennode.ts lacks createCharge")
if (!has("app/api/webhooks/opennode/route.ts", "hashed_order")) bad.push("app/api/webhooks/opennode/route.ts lacks hashed_order")
if (bad.length) {
  console.error('LIVE-4985: ' + bad.join(' | '))
  process.exit(1)
}
console.log('LIVE-4985: built')
