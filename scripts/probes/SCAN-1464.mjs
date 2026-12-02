#!/usr/bin/env node
// SCAN-1464: a Space redeems one of its gift card codes by hand from its Orders tab, in part or in
// full, and two people at the desk cannot spend the same value. Owner ruling 2026-12-01 23:57Z:
// "Hand redeem now, online later".
//
// Reads the IO, the Space-gated actions and the Orders tab for the wiring. The behaviour itself is
// pinned by lib/commerce/digital-delivery.test.ts (gift card desk) and gift-cards.test.ts.
import { readFileSync } from 'node:fs'

const fails = []
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*\/\/.*$/gm, ' ')

const dd = strip(readFileSync('lib/commerce/digital-delivery.ts', 'utf8'))
if (!/export async function redeemSpaceGiftCard\(/.test(dd)) fails.push('no redeem for a Space')
if (!/\.eq\('owner_space_id', spaceId\)/.test(dd)) fails.push('a code is not scoped to the Space that sold it')
if (!/\.contains\('metadata', \{ giftCards: \[\{ code: card\.code, balanceCents: card\.balanceCents \}\] \}\)/.test(dd))
  fails.push('the redeem write is not guarded on the balance it read')

const actions = strip(readFileSync('app/(main)/spaces/[slug]/settings/shop/shop-actions.ts', 'utf8'))
for (const name of ['lookupGiftCardAction', 'redeemGiftCardAction']) {
  const at = actions.indexOf(`export async function ${name}(`)
  if (at < 0) fails.push(`no ${name}`)
  else if (!/gateSpaceWrite\(/.test(actions.slice(at, at + 800))) fails.push(`${name} is not gated to the Space's managers`)
}

const tab = strip(readFileSync('app/(main)/spaces/[slug]/settings/shop/orders-tab.tsx', 'utf8'))
if (!/!readOnly && <GiftCardDesk slug=\{slug\} \/>/.test(tab)) fails.push('the Orders tab has no gift card desk')

if (fails.length) {
  console.error('SCAN-1464 FAIL\n- ' + fails.join('\n- '))
  process.exit(1)
}
console.log('SCAN-1464 ok: a Space redeems its gift card codes by hand from Orders, guarded against double spend')
