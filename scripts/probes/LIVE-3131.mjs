// LIVE-3131: Marketplace and Store buy buttons open the card form as the redesign's checkout layer
// ("Pay on this page" glass panel, "Paying below" quiet trigger, "Paid. Thank you."), with the same
// session, form and settle path.
import { existsSync, readFileSync } from 'node:fs'

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const failures = []
const panel = read('components/billing/checkout-panel.tsx')
const buy = read('app/(main)/marketplace/buy-button.tsx')
const market = read('app/(public)/market/[id]/page.tsx')
const store = read('app/(public)/store/[id]/page.tsx')
if (!/layer\?: boolean/.test(panel) || !/Pay on this page/.test(panel) || !/You stay on this page\. Card details go straight to Stripe\./.test(panel)) failures.push('no checkout layer in the panel')
if (!/Paid\. <span className="serif">Thank you\.<\/span>/.test(panel)) failures.push('no Paid. Thank you. confirmation')
if (!/'Paying below'/.test(buy) || !/layer=\{layer\}/.test(buy)) failures.push('the trigger does not go quiet while the layer is open')
if (!/triggerClassName="btn pa lg wide" layer/.test(market) || !/triggerClassName="btn pa lg wide" layer/.test(store)) failures.push('Market and Store buy buttons do not use the layer')
if (/redirect:\s*'always'/.test(read('components/billing/checkout-form.tsx'))) failures.push('the form leaves the page')
if (failures.length) {
  console.error('LIVE-3131: ' + failures.join('; '))
  process.exit(1)
}
console.log('ok: Marketplace checkout layer in place')
