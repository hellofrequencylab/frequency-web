#!/usr/bin/env node
// LIVE-3305 (owner 2026-12-09, "our product pages are trash"): /market/<id> follows the Marketplace redesign
// export (README section 4). A listing without checkout offers "Message <seller>" for a Space seller too (the
// message reaches the Space's owner), the content column carries Details rows and "Delivery and returns" /
// "Booking and changes" cards built from saved facts, Reviews show only once rated (no open form before purchase,
// no doubled heading), and Questions is one heading with one line when empty. Fails on 92e05f8c, where a Space
// listing said "Message the seller" with no way to, Reviews printed twice with an empty form, and Questions was a stub.
import { existsSync, readFileSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const page = read('app/(public)/market/[id]/page.tsx')
const offers = read('lib/marketplace/listing-offers.ts')
const facts = read('lib/commerce/listing-facts.ts')
const reviews = read('components/marketplace/product-reviews.tsx')
const qna = read('components/marketplace/listing-qna.tsx')
const detail = read('components/frequency/members/marketplace/listing-detail.tsx')
const bad = []
if (!/<ListingContactDialog/.test(page) || /Link href=\{`\/people\/\$\{sellerContact\.handle\}`\} className="btn pa lg wide"/.test(page)) bad.push('the inquiry is not the Message dialog')
if (!/owner_space_id/.test(offers) || !/from\('spaces'\)\.select\('owner_profile_id'\)/.test(offers)) bad.push('a Space listing message has nowhere to go')
if (!/export function listingFacts/.test(facts) || !/details: facts\.details/.test(page) || !/<FqInfoCards cards=\{facts\.cards\}/.test(page)) bad.push('no Details rows or delivery cards')
if (!/variant="listing"/.test(page) || /<FqListingSection title="Reviews">/.test(page)) bad.push('Reviews still sit in a second Reviews heading')
if (!/function ListingReviews/.test(reviews) || !/Bought this\?/.test(reviews)) bad.push('the review form is not folded behind a purchase line')
if (!/bare\b/.test(detail) || !/!bare &&/.test(qna) || !/viewer\.signedIn/.test(qna)) bad.push('Questions still doubles its heading or ignores a signed-in viewer')
if (bad.length) { console.error(`LIVE-3305 FAIL:\n - ${bad.join('\n - ')}`); process.exit(1) }
console.log('LIVE-3305 ok: the Market listing page follows the redesign: a real Message path, facts, delivery cards, reviews when rated.')
