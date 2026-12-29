// LIVE-4982: Health-line payments seam: orders record which provider took them, products carry a health-line tick, each Space's own gateway keys are stored encrypted. Fails until the files and markers below exist.
import { existsSync, readFileSync, readdirSync } from 'node:fs'
const bad = []
function has(path, text) {
  if (path.endsWith('migrations')) return readdirSync(path).some((f) => f.endsWith('.sql') && readFileSync(path + '/' + f, 'utf8').includes(text))
  return existsSync(path) && readFileSync(path, 'utf8').includes(text)
}
if (!has("supabase/migrations", "commerce_payment_accounts")) bad.push("supabase/migrations lacks commerce_payment_accounts")
if (!has("lib/commerce/providers/index.ts", "HEALTH_LINE_PAYMENTS_ENABLED")) bad.push("lib/commerce/providers/index.ts lacks HEALTH_LINE_PAYMENTS_ENABLED")
if (!has(".env.example", "HEALTH_LINE_PAYMENTS_ENABLED")) bad.push(".env.example lacks HEALTH_LINE_PAYMENTS_ENABLED")
if (bad.length) {
  console.error('LIVE-4982: ' + bad.join(' | '))
  process.exit(1)
}
console.log('LIVE-4982: built')
