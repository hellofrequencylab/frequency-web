#!/usr/bin/env node
// LIVE-3311 (owner 2026-12-09, Shop console rebuild PR 3): the Orders tab works like a queue. All / Needs shipping /
// Refunded tabs with counts, search by item or buyer, an empty state that says when nothing is left to ship, the gift
// card desk folded behind one "Redeem a gift card" button, and money cards that fit a phone. Fails on 92e05f8c, where
// the tab was one unfiltered list of up to 50 sales with the gift card desk always open above it.
import { existsSync, readFileSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const view = read('lib/commerce/orders-view.ts')
const tab = read('app/(main)/spaces/[slug]/settings/shop/orders-tab.tsx')
const page = read('app/(main)/spaces/[slug]/settings/shop/page.tsx')
const bad = []
if (!/export function applyOrdersQuery/.test(view) || !/ship: 'Needs shipping'/.test(view)) bad.push('no orders view helper with a Needs shipping queue')
if (!/<UnderlineTabs/.test(tab) || !/<OrdersSearch/.test(tab)) bad.push('the Orders tab has no tabs or search')
if (!/query=\{readOrdersQuery\(sp\)\}/.test(page)) bad.push('the console does not pass the orders query')
if (!/Nothing to ship\./.test(tab)) bad.push('no empty state for a cleared shipping queue')
if (!/function GiftCardFold/.test(tab) || !/Redeem a gift card/.test(tab)) bad.push('the gift card desk is not folded behind a button')
if (/: 'grid-cols-3'/.test(tab)) bad.push('the money cards still squeeze three across on a phone')
if (bad.length) { console.error(`LIVE-3311 FAIL:\n - ${bad.join('\n - ')}`); process.exit(1) }
console.log('LIVE-3311 ok: the Orders tab has All, Needs shipping and Refunded, search, and a folded gift card desk.')
