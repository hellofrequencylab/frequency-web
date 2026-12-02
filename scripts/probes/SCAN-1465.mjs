#!/usr/bin/env node
// SCAN-1465: a buyer spends a gift card code at Frequency checkout, against the Space that sold it.
// Owner ruling 2026-12-01 23:57Z: "Hand redeem now, online later". Hand redeem shipped as SCAN-1464;
// this is the "later". Passes once the product checkout takes a code and draws it down on settle.
import { readFileSync } from 'node:fs'

const fails = []
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*\/\/.*$/gm, ' ')

const checkout = strip(readFileSync('lib/commerce/checkout.ts', 'utf8'))
if (!/giftCode/.test(checkout)) fails.push('product checkout takes no gift card code')
if (!/redeemSpaceGiftCard\(|redeemGiftCard\(/.test(checkout)) fails.push('a paid order never draws a code down')

if (fails.length) {
  console.error('SCAN-1465 FAIL\n- ' + fails.join('\n- '))
  process.exit(1)
}
console.log('SCAN-1465 ok: gift card codes spend at checkout')
