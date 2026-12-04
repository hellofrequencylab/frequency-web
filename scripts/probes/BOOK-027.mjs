// BOOK-027: a guest's booking links never point at the free <slug>.frequencylocal.com subdomain (owner
// 2026-12-04: a walkthrough guest clicked "Confirm my booking" and got NET::ERR_CERT_INVALID on
// hq.frequencylocal.com; "We can't have that happening"). Fails on the tree before: guestBookingUrl built every
// published website's links on its site base, which is the free subdomain when no domain is bound. Checks the
// consequence: without a bound domain, the confirm, manage and book links open the Space page on Frequency.
import { readFileSync } from 'node:fs'

const src = readFileSync('lib/sites/site-booking.ts', 'utf8')
const fn = src.slice(src.indexOf('async function guestBookingUrl'), src.indexOf('export async function siteBookUrl'))
const bad = []
if (!/if \(!bound\) return guestBookingPageUrl\('', false, appOrigin\(\), space\.slug, pageSlug\)/.test(fn))
  bad.push('a Space with no bound domain still sends guests to its free subdomain')
if (fn.indexOf('if (!bound)') > fn.indexOf('siteBaseUrl('))
  bad.push('the subdomain base is built before the bound-domain check')
if (bad.length) {
  console.error(bad.map((x) => `✗ ${x}`).join('\n'))
  process.exit(1)
}
console.log('✓ BOOK-027: guest booking links use a bound domain or Frequency, never the free subdomain')
