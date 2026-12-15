// LIVE-3879. Pins the consequence: an event a Space runs is drawn on its website at /events/<slug>, with the guest RSVP and
// ticket door, so a visitor joins a gathering without being sent to Frequency. Three facts make that true: the site host
// routes /events/<slug> to the site, the site's link mapper keeps /events/<slug> on the site, and a hosted route draws it.
import { existsSync, readFileSync } from 'node:fs'
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const host = read('lib/sites/host.ts')
const theme = read('lib/sites/house-theme.ts')
const route = read('app/hosted/[host]/[page]/[item]/page.tsx')
const event = read('components/sites/site-event.tsx')
const fails = []
if (!/segments\[0\] === SITE_EVENTS_SEGMENT/.test(host)) fails.push('the site host does not route /events/<slug> to the site')
if (!theme.includes('\\/events\\/([a-z0-9][a-z0-9-]*)')) fails.push('siteLocalHref sends /events/<slug> off the site')
if (!/eventSlug=\{item\}/.test(route)) fails.push('no hosted route draws a site event')
if (!/PublicJoinDoorBox[\s\S]*onSite/.test(event)) fails.push('the site event page has no on-site join door')
if (fails.length) {
  console.error(`LIVE-3879 failing: ${fails.join('; ')}`)
  process.exit(1)
}
console.log('LIVE-3879 ok: a Space event is drawn and joined on its own website')
