// HYG-261: server-side GA4 mirrors never mint a phantom user. Dec 1-9 2026 GA4 showed 1,534 qr_scanned
// "users" (46% of all events) against 276 real active users, because an anonymous server event with no
// browser `_ga` id got a random client id. Fails while mirrorToGa can send an event with neither an account
// nor a browser identity, or while the /q scan mirror ignores the scanner's own `_ga` cookie.
import { readFileSync } from 'node:fs'

const bad = []
const track = readFileSync('lib/analytics/track.ts', 'utf8')
const mirror = track.slice(track.indexOf('async function mirrorToGa('))
if (!/if \(!actorProfileId && !clientId\) return/.test(mirror)) bad.push('mirrorToGa still sends anonymous events with no browser identity')
const q = readFileSync('app/q/[slug]/route.ts', 'utf8')
if (!/readGaIdentity\(\)/.test(q) || !/gaIdentity: mirrorGa \? gaIdentity : null/.test(q)) bad.push('the /q scan mirror does not pass the scanner\'s _ga identity')

if (bad.length) {
  console.error('HYG-261 FAIL:\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log('HYG-261 ok: GA4 server mirrors attach to a person or a browser, never a random id')
