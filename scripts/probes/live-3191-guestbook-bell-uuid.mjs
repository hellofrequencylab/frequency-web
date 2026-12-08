// LIVE-3191: the Guestbook bell (ADR-1279) stored the owner's handle in notifications.reference_id, a uuid
// column, so every in-app insert failed ("invalid input syntax for type uuid") and no guestbook bell row was
// ever written. It now stores the owner's profile id, and notificationHref opens a uuid row on the owner's own
// profile (/profile forwards to /people/<handle>) instead of /people/<uuid>, keeping legacy handle rows working.
import { readFileSync } from 'node:fs'

const bad = []
const registry = readFileSync('lib/notifications/registry.ts', 'utf8')
const guestbook = readFileSync('lib/spotlight/guestbook.ts', 'utf8')
const href = readFileSync('lib/notifications/href.ts', 'utf8')
const hrefTest = readFileSync('lib/notifications/href.test.ts', 'utf8')
const bell = registry.slice(registry.indexOf("'guestbook.sign': {\n    event"))
if (!/referenceId: ctx\.ownerProfileId,/.test(bell.slice(0, 900))) bad.push('the guestbook bell does not store the owner profile id')
if (/referenceId: ctx\.ownerHandle/.test(registry)) bad.push('the guestbook bell still stores a handle in reference_id')
if (!/'guestbook\.sign': \{[^}]*ownerProfileId: string/.test(registry)) bad.push('the guestbook.sign context does not carry the owner profile id')
const call = guestbook.slice(guestbook.indexOf("'guestbook.sign',"))
if (!/\n\s+ownerProfileId,\n/.test(call.slice(0, 400))) bad.push('notifyGuestbookSigned does not pass the owner profile id to the bell')
const arm = href.slice(href.indexOf("case 'guestbook':"), href.indexOf("case 'dispatch':"))
if (!/UUID_RE\.test\(id\) \? '\/profile#guestbook' : `\/people\/\$\{id\}#guestbook`/.test(arm)) bad.push('a guestbook bell with a profile id would route to /people/<uuid>')
if (!/reference_type: 'guestbook', reference_id: UUID \}\)\)\)\s*\.toBe\('\/profile#guestbook'\)/.test(hrefTest)) bad.push('href.test.ts does not cover the uuid guestbook row')
if (bad.length) {
  console.error('LIVE-3191: ' + bad.join('; '))
  process.exit(1)
}
console.log('LIVE-3191: the guestbook bell stores a uuid and opens the owner\'s own guestbook')
