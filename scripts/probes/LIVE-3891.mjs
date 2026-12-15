// LIVE-3891. Pins the consequence: a website's own buy and join panel (a membership's join page, a product, package or
// gift card page, an event's ticket door) draws a real pay button, a bordered email field and separate amount choices on
// every website theme. They are the kit's Button, Input, Label and SegmentedControl, whose look lives in the member sheet a
// website never loads, so the base website sheet must draw .btn, .input, .mu-label and .mu-seg inside the data-site-checkout panel.
import { existsSync, readFileSync } from 'node:fs'
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const css = read('components/sites/house-css.ts')
const at = (part) => css.split('\n').find((l) => l.startsWith(`:where([data-house-site]) [data-site-checkout] ${part}{`)) ?? ''
const checks = [
  [/background:var\(--color-primary\)/.test(at('.btn.pa')) && /min-height:3rem/.test(at('.btn')), 'the pay button is still bare text on a website'],
  [/border:1px solid var\(--color-border\)/.test(at('.input')), 'the email field still has no edge on a website'],
  [/display:block/.test(at('.mu-label')), 'the field label still runs into its field'],
  [/gap:/.test(at('.mu-seg')) && /background:var\(--color-primary\)/.test(at('.mu-seg>.on')), 'a gift card\'s amounts still run together with no chosen state'],
  [/data-site-checkout=""/.test(read('components/sites/site-join.tsx')) && /data-site-checkout=""/.test(read('components/sites/site-product.tsx')), 'the join and product pages no longer wear the panel the sheet dresses'],
]
const fails = checks.filter(([ok]) => !ok).map(([, why]) => why)
if (fails.length) {
  console.error(`LIVE-3891 failing: ${fails.join('; ')}`)
  process.exit(1)
}
console.log('LIVE-3891 ok: a website draws its own buy and join panel')
