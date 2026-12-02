#!/usr/bin/env node
// SCAN-1463: a paid digital order hands itself over. A gift card issues a code per unit, a download
// or a link reaches the buyer, in the receipt and on the page, with no step from the seller.
// Owner 2026-12-01 ("give them a download link", gift cards; ruling 23:57Z: hand redeem now).
//
// Reads the planner, the settle, the receipt and the Buy button for the wiring. The behaviour itself
// is pinned by lib/commerce/gift-cards.test.ts and digital-delivery.test.ts.
import { readFileSync } from 'node:fs'

const fails = []
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*\/\/.*$/gm, ' ')

const gift = readFileSync('lib/commerce/gift-cards.ts', 'utf8')
if (!/export function planGiftCards\(/.test(gift)) fails.push('no gift card planner')
if (!/have\.has\(`\$\{line\.itemId\}:\$\{unit\}`\)/.test(gift)) fails.push('the planner is not idempotent per line unit')
if (!/export function redeemGiftCard\(/.test(gift)) fails.push('no redemption math')

const settle = strip(readFileSync('lib/commerce/checkout.ts', 'utf8'))
const receipts = settle.indexOf("runStep('receipts'")
const deliver = settle.indexOf('deliverDigitalOrder(db(), row.id)')
if (deliver < 0) fails.push('the settle never hands over a digital order')
else if (receipts < 0 || deliver < receipts) fails.push('the hand-over does not run inside the receipts step, before the receipt')
if (!/export async function deliveriesForSession\(/.test(settle)) fails.push('the on-page settle cannot read the hand-over')

const receipt = strip(readFileSync('lib/commerce/order-receipt.ts', 'utf8'))
if (!/deliveryLines\(order\.deliveries/.test(receipt)) fails.push('the buyer receipt does not carry codes, downloads or links')

const button = strip(readFileSync('app/(main)/marketplace/buy-button.tsx', 'utf8'))
if (!/<OrderHandover deliveries=\{deliveries\}/.test(button)) fails.push('the on-page confirmation does not show the hand-over')

const dd = strip(readFileSync('lib/commerce/digital-delivery.ts', 'utf8'))
if (!/fulfillment_status: 'delivered'/.test(dd)) fails.push('an all-digital order is not marked delivered')

if (fails.length) {
  console.error('SCAN-1463 FAIL\n- ' + fails.join('\n- '))
  process.exit(1)
}
console.log('SCAN-1463 ok: paid digital orders issue gift card codes and hand over downloads and links')
