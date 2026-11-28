// A paid sale is never left unrecorded (owner ask 2026-11-27: "Double check our full system and
// figure out best practice"; project thread "Trace the House of Fates payment"). One row id per run:
//   LIVE-2564  the half-hourly reconcile cron settles every ticket, donation and order that Stripe
//              says is paid but that is still pending here, and logs each repair.
// Each check reads the code that decides the consequence (comments stripped).
import { readFileSync } from 'node:fs'

const id = process.argv[2]
const bad = []
const read = (f) => {
  try {
    return readFileSync(f, 'utf8')
  } catch {
    bad.push(`cannot read ${f}`)
    return ''
  }
}
const code = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

if (id === 'LIVE-2564') {
  const route = code(read('app/api/cron/reconcile-transfers/route.ts'))
  if (!route.includes('await reconcilePendingSales(')) bad.push('the cron never runs the sales reconcile pass')
  const vercel = read('vercel.json')
  if (!vercel.includes('/api/cron/reconcile-transfers')) bad.push('the cron that carries the pass is not scheduled')
  const pass = code(read('lib/billing/sales-reconcile.ts'))
  for (const [fn, what] of [
    ['recordTicketFromSessionId', 'tickets'],
    ['recordSpaceDonationFromSessionId', 'donations'],
    ['recordCommerceOrderFromSessionId', 'shop orders'],
  ]) {
    if (!pass.includes(`${fn}(id)`)) bad.push(`${what} are not reconciled`)
  }
  if (!pass.includes(".eq('status', 'pending')")) bad.push('the pass does not read pending sales')
  if (!pass.includes("log.warn('sales.reconcile.repaired'")) bad.push('a repair is silent, so a lost webhook stays invisible')
} else {
  bad.push(`unknown row ${id}`)
}

if (bad.length) {
  console.error(`${id}: FAIL\n- ${bad.join('\n- ')}`)
  process.exit(1)
}
console.log(`${id}: ok`)
