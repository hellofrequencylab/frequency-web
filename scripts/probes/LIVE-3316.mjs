#!/usr/bin/env node
// LIVE-3316 (owner 2026-12-09, Shop rebuild follow-up): a buyer can review what they bought from their own Orders page.
// Each paid line on /orders offers "Leave a review" (or "Edit your review" once they have), opening the same review
// form the Market listing uses. Fails on fc68665a, where reviews could only be left from the listing's fold.
import { existsSync, readFileSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const orders = read('lib/commerce/orders.ts')
const reviews = read('lib/commerce/reviews.ts')
const form = read('components/marketplace/product-reviews.tsx')
const button = read('components/marketplace/order-review-button.tsx')
const page = read('app/(main)/orders/page.tsx')
const bad = []
if (!/commerce_order_items\(id, product_id,/.test(orders) || !/productId: string \| null/.test(orders)) bad.push('order lines do not carry their product id')
if (!/export async function myReviewsFor/.test(reviews)) bad.push('no read of the buyer\'s own reviews')
if (!/export function ReviewForm/.test(form)) bad.push('the review form is not shared')
if (!/Leave a review/.test(button) || !/Edit your review/.test(button) || !/<ReviewForm/.test(button)) bad.push('no review button on order lines')
if (!/<OrderReviewButton/.test(page) || !/myReviewsFor\(/.test(page)) bad.push('the Orders page does not offer a review per line')
if (bad.length) { console.error(`LIVE-3316 FAIL:\n - ${bad.join('\n - ')}`); process.exit(1) }
console.log('LIVE-3316 ok: each paid line on /orders offers Leave a review or Edit your review.')
