// LIVE-3889. Pins the consequence: a Shear Karma site laid down from the kit ("Replace my pages") draws its packages as the
// design system's BookingCards and its gift cards from the Space's own shop, so the products and packages LIVE-3882 sells
// on the site show up without an owner finding two switches in the editor. Facts that make it true: the kit's Memberships
// page holds a Booking block asking for packages and a Shop block asking for the live shop, and a package card in a card
// grid keeps its one column (the card layout's two-column rule no longer reaches it).
import { existsSync, readFileSync } from 'node:fs'
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const kit = read('lib/sites/kits/shear-site.ts')
const css = read('components/sites/role-blocks-css.ts')
const checks = [
  [/role\('RoleBooking', \{[^}]*eyebrow: 'Packages'[^}]*packages: true/.test(kit), 'the kit\'s packages are not a Booking block asking for packages'],
  [/role\('RoleShop', \{\s*live: true,[^}]*eyebrow: 'Gift cards'/.test(kit), 'the kit\'s gift cards do not read the Space shop'],
  [!/role\('RoleMembership', \{[^}]*eyebrow: 'Packages'/.test(kit), 'the kit still draws packages as membership tiers'],
  [/\[data-variant="cards"\] \[data-part="item"\]:not\(\[data-kind="package"\]\)\{grid-template-columns:1fr auto/.test(css), 'a package card in a card grid is still split into two columns'],
]
const fails = checks.filter(([ok]) => !ok).map(([, why]) => why)
if (fails.length) {
  console.error(`LIVE-3889 failing: ${fails.join('; ')}`)
  process.exit(1)
}
console.log('LIVE-3889 ok: the Shear kit draws its packages and gift cards from the Space, as cards')
