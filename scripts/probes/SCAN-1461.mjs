#!/usr/bin/env node
// SCAN-1461: product checkout is one page, like event tickets. Owner 2026-12-01: "We do not want
// people going to a Stripe page to pay for products."
//
// Fails when the commerce checkout sends a physical cart or a Card processing line to the hosted
// page again, when the on-page form stops drawing Stripe's shipping address field, or when it stops
// listing the lines and the session total before Pay.
import { readFileSync } from 'node:fs'

const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*\/\/.*$/gm, ' ').replace(/\{\/\*[\s\S]*?\*\/\}/g, ' ')
const fails = []

const checkout = strip(readFileSync('lib/commerce/checkout.ts', 'utf8'))
if (/needsShipping\s*\|\|\s*guestFee\s*>\s*0\s*\?\s*'hosted'/.test(checkout) || /needsShipping\s*\?\s*'hosted'/.test(checkout)) {
  fails.push('a physical cart or the Card processing line still forces hosted Checkout')
}
if (!/shipping_address_collection/.test(checkout)) fails.push('the session no longer asks Stripe to validate a shipping address')
if (!/collectShipping: true/.test(checkout)) fails.push('the caller is not told to draw the address field')

const form = strip(readFileSync('components/billing/checkout-form.tsx', 'utf8'))
if (!/<ShippingAddressElement/.test(form)) fails.push('the on-page form draws no shipping address field')
if (!/checkout\.lineItems/.test(form) || !/checkout\.total\.total\.amount/.test(form)) fails.push('the on-page form does not list the lines and the total')

for (const f of ['app/(main)/marketplace/buy-button.tsx', 'components/marketplace/cart-checkout.tsx']) {
  if (!/collectShipping=\{collectShipping\}/.test(readFileSync(f, 'utf8'))) fails.push(`${f} does not pass the shipping flag to the panel`)
}

if (fails.length) {
  console.error('SCAN-1461 FAIL\n- ' + fails.join('\n- '))
  process.exit(1)
}
console.log('SCAN-1461 ok: physical goods and the Card processing line pay on the page')
