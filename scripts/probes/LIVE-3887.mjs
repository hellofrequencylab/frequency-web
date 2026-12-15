// LIVE-3887. A live walkthrough of a salon's booking setup (Shear Karma, 2026-12-15) found five gaps. This pins
// the consequence of each fix:
//   1. LENGTH   an owner can give a service any length from 5 to 480 minutes in 5 minute steps, not six choices.
//   2. PRICE    an owner can type a price (set, or a starting price) and a booker sees it; a price that is only
//               shown never takes payment.
//   3. POLICY   an owner can write a booking policy, shown before a booker confirms (Space and website) and in
//               the booker's emails.
//   4. CHEVRON  the dropdown chevron is sized on every website, so the time zone menu does not draw a huge arrow.
//   5. LINKS    a guest's booking links stay on the website's free subdomain once that address loads over https.
import { existsSync, readFileSync } from 'node:fs'
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')

const terms = read('lib/spaces/booking-terms.ts')
const form = read('components/spaces/booking-service-types-form.tsx')
const booking = read('lib/spaces/booking.ts')
const sync = read('lib/spaces/service-product-sync.ts')
const member = read('components/spaces/booking-service-member.tsx')
const summary = read('components/spaces/booking-summary.tsx')
const picker = read('components/spaces/booking-picker.tsx')
const bookingMember = read('components/spaces/booking-member.tsx')
const section = read('app/(main)/spaces/[slug]/settings/availability/section.tsx')
const sitePage = read('components/sites/site-page.tsx')
const siteBooking = read('components/sites/site-booking.tsx')
const email = read('lib/email.ts')
const notify = read('lib/spaces/booking-notify.ts')
const house = read('components/sites/house-css.ts')
const links = read('lib/sites/site-booking.ts')
const address = read('lib/sites/site-address.ts')

const fails = []

// 1. LENGTH
if (/const DURATIONS = \[15, 30, 45, 60, 90, 120\]/.test(form)) fails.push('1 length: the form still offers six fixed lengths')
if (!/SERVICE_MINUTES_MIN = 5\b/.test(terms) || !/SERVICE_MINUTES_MAX = 480\b/.test(terms) || !/SERVICE_MINUTES_STEP = 5\b/.test(terms))
  fails.push('1 length: the range is not 5 to 480 minutes in 5 minute steps')
if (!/parseServiceMinutes\(r\.minutes\)/.test(form) || !/durationMinutes: minutes,/.test(form)) fails.push('1 length: the form does not check and send the typed length')

// 2. PRICE
if (!/data-service-price/.test(form) || !/parseServicePrice\(r\.price\)/.test(form) || !/\bpriceCents,\n\s*priceMode,/.test(form))
  fails.push('2 price: the owner form has no price field that is saved')
if (!/servicePriceLabel\(service\)/.test(member) || !/servicePriceLabel\(service\)/.test(summary)) fails.push('2 price: the booking pages do not show the price label')
if (!/priceMode === 'from' \? `From \$\{price\}`/.test(terms)) fails.push('2 price: a starting price is not shown as From')
if (!/servicePriceModesPatch\(modes\)/.test(booking) || !/withPriceModes\(spaceId/.test(booking)) fails.push('2 price: how a price works is not saved and read back')
if (!/chargeablePrice\(s\.priceCents\) && \(s\.priceMode \?\? 'paid'\) === 'paid'/.test(sync)) fails.push('2 price: a price that is only shown could still take payment')

// 3. POLICY
if (!/export async function setBookingPolicy\(/.test(booking) || !/BookingPolicyForm/.test(section)) fails.push('3 policy: the owner has nowhere to write it')
if (!/data-booking-policy/.test(picker)) fails.push('3 policy: the confirm step does not show it')
if (!/policy=\{readBookingPolicy\(space\.preferences\)\}/.test(sitePage) || !/policy=\{policy\}/.test(siteBooking)) fails.push('3 policy: the website Book page does not show it')
if ((bookingMember.match(/policy=\{policy\}/g) ?? []).length < 4) fails.push('3 policy: the Space Book page does not show it on every path')
if ((email.match(/bookingPolicyHtml\(p\.policy\)/g) ?? []).length < 2 || (notify.match(/policy: await bookingPolicyOf\(/g) ?? []).length < 2)
  fails.push("3 policy: the booker's emails do not carry it")

// 4. CHEVRON
if (!/:where\(\[data-house-site\]\) \.mu-select>svg\{[^}]*width:1rem;height:1rem/.test(house)) fails.push('4 chevron: the base website sheet does not size the dropdown chevron')

// 5. LINKS
if (!/export async function servedFreeAddress\(/.test(address)) fails.push('5 links: nothing checks that the free address loads')
if (!/const bound = domain \?\? \(published \? await servedFreeAddress\(space\.slug\) : null\)/.test(links))
  fails.push("5 links: a guest's links leave a website whose free subdomain loads")
// BOOK-027 still holds: with no host known to load, the links open Frequency.
if (!/if \(!bound\) return guestBookingPageUrl\('', false, appOrigin\(\), space\.slug, pageSlug\)/.test(links)) fails.push('5 links: BOOK-027 fallback to Frequency is gone')

if (fails.length) {
  console.error(`LIVE-3887 failing:\n${fails.map((f) => `  ✗ ${f}`).join('\n')}`)
  process.exit(1)
}
console.log('LIVE-3887 ok: any service length, prices shown, a booking policy, a sized chevron, and guest links that stay on the website')
