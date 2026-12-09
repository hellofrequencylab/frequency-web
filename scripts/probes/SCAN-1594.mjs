#!/usr/bin/env node
// SCAN-1594: no orphaned Shop server action. #6093 moved the In-the-Market switch onto bulkSpaceCatalogAction,
// leaving setSpaceListingMarketPublishedAction as a public POST endpoint nothing in the app calls.
import { readFileSync } from 'node:fs'
const s = readFileSync('app/(main)/spaces/[slug]/settings/shop/shop-actions.ts', 'utf8')
if (/export async function setSpaceListingMarketPublishedAction/.test(s)) {
  console.error('SCAN-1594: setSpaceListingMarketPublishedAction is still exported with no caller')
  process.exit(1)
}
if (!/op === 'market_on'/.test(s)) { console.error('SCAN-1594: the bulk Market switch is gone (premise changed)'); process.exit(1) }
console.log('SCAN-1594: ok')
