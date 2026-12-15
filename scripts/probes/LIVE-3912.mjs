// LIVE-3912. Pins the consequence: a Space's bookable services carry a group, the owner sets it, and the Book page
// sorts the services under their groups. Before, Shear Karma's 32 services drew as one long flat list.
import { existsSync, readFileSync } from 'node:fs'
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const terms = read('lib/spaces/booking-terms.ts')
const lib = read('lib/spaces/booking.ts')
const form = read('components/spaces/booking-service-types-form.tsx')
const book = read('components/spaces/booking-service-member.tsx') + read('components/spaces/booking-service-menu.tsx') // LIVE-3917 moved the grouped menu into its own file
const checks = [
  [/const CATEGORIES_PREF_KEY = 'bookingCategories'/.test(terms) && /export function serviceCategoriesPatch/.test(terms), 'a service group has nowhere to be kept'],
  [/serviceCategoriesPatch\(groups\)/.test(lib) && /category: groups\[s\.id\] \?\? null/.test(lib), 'the booking library neither reads nor saves the group'],
  [/Group \(optional\)/.test(form) && /category: r\.category\.trim\(\) \|\| null/.test(form), 'the owner has no way to set a service group'],
  [/export function groupServices/.test(book) && /data-service-group-name/.test(book), 'the Book page does not group services'],
]
const fails = checks.filter(([ok]) => !ok).map(([, why]) => why)
if (fails.length) {
  console.error(`LIVE-3912 failing: ${fails.join('; ')}`)
  process.exit(1)
}
console.log('LIVE-3912 ok: the Book page sorts services under the groups the owner sets')
