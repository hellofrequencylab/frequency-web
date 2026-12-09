#!/usr/bin/env node
// LIVE-3317 (owner 2026-12-09, Shop rebuild follow-up): on /market/<id> Reviews follow Questions, the content order the
// Marketplace design sets (About, Details, Delivery, Questions, Reviews, More from the seller). Fails on fc68665a,
// where the listing passed Reviews in the footer slot, which renders above Questions.
import { existsSync, readFileSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const detail = read('components/frequency/members/marketplace/listing-detail.tsx')
const page = read('app/(public)/market/[id]/page.tsx')
const bad = []
const q = detail.indexOf('<ListingQna'), r = detail.indexOf('{reviews}'), m = detail.indexOf('{more &&')
if (!(q > -1 && r > q && m > r)) bad.push('the listing template has no reviews slot between Questions and More')
if (!/reviews=\{/.test(page) || !/variant="listing"/.test(page.slice(page.indexOf('reviews={'), page.indexOf('footer={')))) bad.push('/market/<id> does not pass its Reviews to the slot after Questions')
if (bad.length) { console.error(`LIVE-3317 FAIL:\n - ${bad.join('\n - ')}`); process.exit(1) }
console.log('LIVE-3317 ok: Reviews render after Questions on the Market listing page.')
