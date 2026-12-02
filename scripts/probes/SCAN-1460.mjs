#!/usr/bin/env node
// SCAN-1460: a Space can sell a gift card, a download or a link after purchase, not only a shipped
// good. Owner 2026-12-01 (Toni's gift card saved as physical and checkout asked for a shipping address).
//
// Fails when the Shop Catalog form stops offering the four delivery choices, when the create or edit
// action stops storing a non-shipped choice as product_kind 'digital' (which keeps checkout on-page
// and off the shipping address form), or when the delivery sanitizer accepts a non-http link.
import { readFileSync, existsSync } from 'node:fs'

const fails = []
const delivery = 'lib/commerce/delivery.ts'
if (!existsSync(delivery)) fails.push(`${delivery} is missing`)
else {
  const src = readFileSync(delivery, 'utf8')
  if (!/DELIVERY_MODES[^=]*=\s*\['ship', 'download', 'gift_card', 'link'\]/.test(src)) fails.push('the four delivery modes are not declared')
  if (!/mode === 'ship' \? 'physical' : 'digital'/.test(src)) fails.push('a non-shipped mode no longer stores as digital')
  if (!/protocol === 'https:' \|\| u\.protocol === 'http:'/.test(src)) fails.push('delivery links are not limited to http(s)')
}

const form = readFileSync('app/(main)/spaces/[slug]/settings/shop/item-form.tsx', 'utf8')
if (!/DELIVERY_MODES\.map/.test(form)) fails.push('the Catalog form does not offer the delivery choices')
if (!/fd\.set\('delivery'/.test(form)) fails.push('the Catalog form does not post the delivery')
if (/return 'physical'\n\}/.test(form)) fails.push('the Catalog form still saves every product as physical')

const actions = readFileSync('app/(main)/spaces/[slug]/settings/shop/shop-actions.ts', 'utf8')
if (!/productKindForDelivery\(mode \?\? 'ship'\)/.test(actions)) fails.push('create does not derive the kind from the delivery')
if (!/sanitizeDelivery\(patch\.metadata\.delivery\)/.test(actions)) fails.push('edit does not re-sanitize the delivery')

if (fails.length) {
  console.error('SCAN-1460 FAIL\n- ' + fails.join('\n- '))
  process.exit(1)
}
console.log('SCAN-1460 ok: Catalog offers ship, download, gift card and link; non-shipped items store as digital')
