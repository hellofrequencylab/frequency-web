// LIVE-3132: the cart and My orders are drawn on the Marketplace redesign (member kit, "Ready when you
// are." with a "Before you pay" summary that holds the checkout layer; "What you've picked up." with one
// card per order, a status pill and the Paid/Shipped/Delivered steps), with every data seam unchanged.
import { existsSync, readFileSync } from 'node:fs'

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const failures = []
const cart = read('app/(main)/cart/page.tsx')
const orders = read('app/(main)/orders/page.tsx')
const sellers = read('components/marketplace/cart-sellers.tsx')
const pay = read('components/marketplace/cart-checkout.tsx')
const css = read('app/themes/frequency/members-market.css')
if (!/<MembersBody className="fqm-market">/.test(cart) || !/Ready when <span className="serif">you are\.<\/span>/.test(cart)) failures.push('the cart is not on the redesign head')
if (!/Before you pay/.test(cart) || !/className="mk-csum"/.test(cart)) failures.push('the cart has no Before you pay summary')
if (!/\blayer\b/.test(pay) || !/'Paying below'/.test(pay) || !/`Pay \$\{priceLabel\}`/.test(pay)) failures.push('the cart Pay button does not open the checkout layer')
if (!/className="mk-cgroup"/.test(sellers) || !/data-cart-seller=/.test(sellers) || !/data-cart-line=/.test(sellers)) failures.push('the cart seller groups lost their cards or data hooks')
if (!/<MembersBody className="fqm-market(?: [\w-]+)*">/.test(orders) || !/What you&apos;ve <span className="serif">picked up\.<\/span>/.test(orders)) failures.push('orders is not on the redesign head')
if (!/function orderPill\(/.test(orders) || !/'Dispute open'/.test(orders) || !/className="mk-order-steps"/.test(orders)) failures.push('orders draw no status pill or shipping steps')
if (!/recordCommerceOrderFromSessionId/.test(orders) || !/listMyEventTickets\(profileId\)/.test(orders)) failures.push('orders lost the hosted settle or the event tickets')
if (!/\.mk-csum\{/.test(css) || !/\.mk-order\{/.test(css)) failures.push('the sheet has no cart or order styles')
if (failures.length) {
  console.error('LIVE-3132: ' + failures.join('; '))
  process.exit(1)
}
console.log('ok: cart and orders on the Marketplace redesign')
