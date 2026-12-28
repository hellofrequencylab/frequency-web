// LIVE-3262: a Travel trip that takes a deposit prints its cheapest ROOM as the "from" price, never the deposit. Fails on base,
// where the next trip's price is the events reader's floor over every active tier, so a $1,450 trip with a $400 Deposit tier
// reads "From $400" on the Home ticket and the Trips list.
import { readFileSync, existsSync } from 'node:fs'

const read = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : '')
const from = read('lib/sites/travel-live-from.ts')
const test = read('lib/sites/travel-live-from.test.ts')
const fail = []
if (!/function roomFloorLabel\(/.test(from) || !/DEPOSIT\.test\(t\.name\) \|\| BALANCE\.test\(t\.name\)/.test(from)) fail.push('the next trip still prints the lowest tier, which is the deposit')
if (!/i === (?:0|lead) && nextPrice \? nextPrice : grouped\(e\.priceLabel\)/.test(from)) fail.push('the room floor is not what the next trip prints')
if (!/priceLabel: 'From \$300'[\s\S]*toBe\('From \$1,450'\)/.test(test)) fail.push('no test holds a deposit out of the trip price')
if (fail.length) {
  console.error(fail.map((f) => `✗ ${f}`).join('\n'))
  process.exit(1)
}
console.log('✓ a trip with a deposit prints its cheapest room as the price')
