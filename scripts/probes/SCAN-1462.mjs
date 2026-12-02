#!/usr/bin/env node
// SCAN-1462: a signed-out buyer can pay for a shop product with just an email, on the page, like an
// event ticket. Owner 2026-12-01 (one-page checkout like events; a Space's buyers are mostly guests).
//
// Fails when the commerce checkout refuses guests for physical or digital products again, when the
// Buy button sends a signed-out buyer away to sign in instead of asking for an email, or when the
// seller's Orders tab shows a guest order with no address to send it to.
import { readFileSync } from 'node:fs'

const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*\/\/.*$/gm, ' ')
const fails = []

const checkout = strip(readFileSync('lib/commerce/checkout.ts', 'utf8'))
const kinds = checkout.match(/GUEST_BUYABLE_KINDS = new Set\(\[([^\]]*)\]\)/)
if (!kinds) fails.push('no guest-buyable kind list in the checkout')
else for (const k of ['journey', 'physical', 'digital']) if (!kinds[1].includes(`'${k}'`)) fails.push(`guests cannot buy ${k}`)
if (/product_kind !== 'journey'\)\)\s*\{\s*return \{ error: 'Sign in to buy this\.' \}/.test(checkout)) fails.push('the guest door is Journey-only again')

const button = strip(readFileSync('app/(main)/marketplace/buy-button.tsx', 'utf8'))
if (!/startGuestCheckoutAction\(/.test(button)) fails.push('the Buy button never offers the guest door')
if (!/type="email"/.test(button)) fails.push('the Buy button asks a signed-out buyer for no email')
if (/router\.push\(`\/sign-in\?next=/.test(button)) fails.push('the Buy button still sends a signed-out buyer to sign in')

const orders = readFileSync('lib/commerce/orders.ts', 'utf8')
if (!/'id, buyer_profile_id, guest_email,/.test(orders)) fails.push('order reads drop the guest email')
const tab = readFileSync('app/(main)/spaces/[slug]/settings/shop/orders-tab.tsx', 'utf8')
if (!/r\.order\.guestEmail/.test(tab)) fails.push('the Space Orders tab does not show a guest buyer\'s email')

if (fails.length) {
  console.error('SCAN-1462 FAIL\n- ' + fails.join('\n- '))
  process.exit(1)
}
console.log('SCAN-1462 ok: signed-out buyers pay for shop products with an email; sellers see it')
