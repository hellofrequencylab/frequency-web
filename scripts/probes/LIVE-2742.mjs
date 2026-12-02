// LIVE-2742: The Business of Community page sells the course through its live $398 Stripe Payment Link (owner
// 2026-12-02). Every main button opens the link, the link is one constant in lib/courses/boc-offer.ts, and the
// 15-minute call stays beside it as the talk-first door.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const bad = []

const offer = read('lib/courses/boc-offer.ts')
if (!/export const BOC_PAYMENT_LINK = 'https:\/\/buy\.stripe\.com\/[A-Za-z0-9]+'/.test(offer)) bad.push('boc-offer.ts has no live Stripe Payment Link constant')

const kit = read('components/frequency/site/pages/courses/business-of-community.tsx')
const seat = (kit.match(/function SaveSeat\(\) \{([\s\S]*?)\n\}/) || [])[1] || ''
if (!seat.includes('href={BOC_PAYMENT_LINK}')) bad.push('the main course button does not open the Payment Link')
if (seat.includes('CREATOR_CALL_URL')) bad.push('the main course button still opens the call instead of checkout')
if ((kit.match(/<SaveSeat \/>/g) || []).length < 3) bad.push('fewer than three buy buttons on the course page')
if (!kit.includes('href={CREATOR_CALL_URL}')) bad.push('the talk-first call link is gone')

if (bad.length) {
  console.error('LIVE-2742 FAIL\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log('LIVE-2742 PASS')
