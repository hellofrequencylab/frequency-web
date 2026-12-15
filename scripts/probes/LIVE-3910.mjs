// LIVE-3910. Pins the consequence: a Shear site's Book page wears the theme. The shared booking picker drew each service as
// a kit card in the app's bold sans with a plain price; it now marks each card, name, length and note, and the Shear sheet
// dresses them as the site's own cards (display serif names, the clay price every menu and package card uses).
import { existsSync, readFileSync } from 'node:fs'
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const picker = read('components/spaces/booking-service-member.tsx')
const css = read('components/sites/shear-css.ts')
const checks = [
  [['data-service-card', 'data-service-name', 'data-service-length', 'data-service-note'].every((h) => picker.includes(h)), 'the booking picker gives its service cards no hooks'],
  [/\[data-service-name\]\{font-family:var\(--shk-font-display\)/.test(css), 'Shear does not set service names in its display serif'],
  [/\[data-service-card\] \[data-service-price\]\{[^}]*color:var\(--shk-clay\)/.test(css), 'Shear does not colour service prices like its menus'],
]
const fails = checks.filter(([ok]) => !ok).map(([, why]) => why)
if (fails.length) {
  console.error(`LIVE-3910 failing: ${fails.join('; ')}`)
  process.exit(1)
}
console.log('LIVE-3910 ok: the Shear Book page wears the theme')
