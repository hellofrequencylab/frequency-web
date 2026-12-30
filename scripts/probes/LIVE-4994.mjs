// LIVE-4994: nightly match for orders paid on a Space's own gateway. Fails until the match module exists.
import { existsSync, readFileSync } from 'node:fs'
const file = 'lib/commerce/providers/nightly-match.ts'
if (!existsSync(file) || !readFileSync(file, 'utf8').includes('reconcileOffStripeOrders')) {
  console.error('LIVE-4994: ' + file + ' lacks reconcileOffStripeOrders')
  process.exit(1)
}
console.log('LIVE-4994: built')
