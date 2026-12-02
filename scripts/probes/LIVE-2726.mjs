#!/usr/bin/env node
// LIVE-2726: the Market listing shows New / Used only on physical goods, never on a gift card, download or session.
import { readFileSync } from 'node:fs'
const src = readFileSync('lib/listings-shared/detail-view.ts', 'utf8')
if (!/terms: opts\.terms \?\? \(product\.productKind === 'physical' && product\.condition/.test(src)) {
  console.error('the listing condition line is not limited to physical products')
  process.exit(1)
}
console.log('LIVE-2726 condition only on goods: ok')
