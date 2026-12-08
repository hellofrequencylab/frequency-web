// BOOK-029: the booking bell (BOOK-026) stores the Space id in notifications.reference_id, a uuid column.
// It stored the Space slug, so every bell insert failed ("invalid input syntax for type uuid") and none was ever delivered.
import { readFileSync } from 'node:fs'

const bad = []
const registry = readFileSync('lib/notifications/registry.ts', 'utf8')
const notify = readFileSync('lib/spaces/booking-notify.ts', 'utf8')
const href = readFileSync('lib/notifications/href.ts', 'utf8')
const bell = registry.slice(registry.indexOf("'booking.owner': {\n    event"))
if (!/referenceId: ctx\.spaceId,/.test(bell.slice(0, 1200))) bad.push('the booking bell does not store the Space id')
if (/referenceId: ctx\.spaceSlug/.test(registry)) bad.push('a bell still stores a Space slug in reference_id')
if ((notify.match(/spaceId: ctx\.spaceId,\n {6}\}\)/g) ?? []).length < 2) bad.push('a booking bell call does not pass the Space id')
if (!/case 'booking':\n\s+return id && !UUID_RE\.test\(id\)/.test(href)) bad.push('a booking bell with a Space id would route to /spaces/<uuid>')
if (bad.length) {
  console.error('BOOK-029: ' + bad.join('; '))
  process.exit(1)
}
console.log('BOOK-029: the booking bell stores a uuid and opens a real page')
