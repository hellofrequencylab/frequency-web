// LIVE-3253: The Business of Community course page takes the card on the page (owner card 2026-12-08). The buy
// buttons open BuyButton for the course's Journey product, named once in lib/courses/boc-offer.ts.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const bad = []

const offer = read('lib/courses/boc-offer.ts')
if (!/export const BOC_PRODUCT_ID: string \| null = '[0-9a-f-]{36}'/.test(offer)) bad.push('boc-offer.ts names no course product')

const kit = read('components/frequency/site/pages/courses/business-of-community.tsx')
const seat = (kit.match(/function SaveSeat\(\) \{([\s\S]*?)\n\}/) || [])[1] || ''
if (!/<BuyButton[\s\S]*productId=\{BOC_PRODUCT_ID\}/.test(seat)) bad.push('the course button does not open the on-page checkout')
if (!kit.includes("from '@/app/(main)/marketplace/buy-button'")) bad.push('the course page does not use the shared BuyButton')

if (bad.length) {
  console.error('LIVE-3253 FAIL\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log('LIVE-3253 PASS: the course buttons open the on-page checkout for its Journey product')
