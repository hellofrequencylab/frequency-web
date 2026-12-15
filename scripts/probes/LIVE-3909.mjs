// LIVE-3909. Pins the consequence: an event on a Space website whose joining is not open (no tickets on sale yet, or RSVPs
// or tickets closed) still gives the visitor a next step on the site: a link to the site's own way to write in, to ask to
// hold a seat. Before, the Shear site's Reiki Level 1 page said only that tickets were not on sale, with nowhere to go.
import { existsSync, readFileSync } from 'node:fs'
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const door = read('components/events/public-join-door.tsx')
const event = read('components/sites/site-event.tsx')
const page = read('components/sites/site-page.tsx')
const checks = [
  [/case 'not_ready':\s*body = askHref \?/.test(door) && /Ask to hold a seat/.test(door), 'a closed join door offers no way to ask for a seat'],
  [/askHref=\{askHref\}/.test(event) && /Ask to hold a seat/.test(event), 'the site event page does not pass its ask link to the door'],
  [/askHref=\{siteLinks\.contactHref \?\? siteLinks\.formHref/.test(page), 'the site does not hand the event page its own contact link'],
]
const fails = checks.filter(([ok]) => !ok).map(([, why]) => why)
if (fails.length) {
  console.error(`LIVE-3909 failing: ${fails.join('; ')}`)
  process.exit(1)
}
console.log('LIVE-3909 ok: a closed event door on a website offers to hold a seat')
