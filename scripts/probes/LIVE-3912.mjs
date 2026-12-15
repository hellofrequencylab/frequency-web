// LIVE-3912. Pins the consequence: a Space's bookable services carry a group, the owner sets it, and the Book page
// sorts the services under their groups. Before, Shear Karma's 32 services drew as one long flat list.
import { existsSync, readFileSync } from 'node:fs'
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const mig = read('supabase/migrations/20270350030000_space_service_categories.sql')
const lib = read('lib/spaces/booking.ts')
const form = read('components/spaces/booking-service-types-form.tsx')
const book = read('components/spaces/booking-service-member.tsx')
const checks = [
  [/add column if not exists category text/.test(mig), 'no category column on space_service_types'],
  [/SERVICE_TYPE_COLS_CATEGORY = `\$\{SERVICE_TYPE_COLS_MEETING\}, category`/.test(lib) && /const shapes = \[withCategory,/.test(lib), 'the booking library neither reads nor saves the group'],
  [/Group \(optional\)/.test(form) && /category: r\.category\.trim\(\) \|\| null/.test(form), 'the owner has no way to set a service group'],
  [/export function groupServices/.test(book) && /data-service-group-name/.test(book), 'the Book page does not group services'],
]
const fails = checks.filter(([ok]) => !ok).map(([, why]) => why)
if (fails.length) {
  console.error(`LIVE-3912 failing: ${fails.join('; ')}`)
  process.exit(1)
}
console.log('LIVE-3912 ok: the Book page sorts services under the groups the owner sets')
