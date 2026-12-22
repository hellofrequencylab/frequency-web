// LIVE-3660: The Business of Community promises a full refund through Week 2 and a 12-seat Run (owner card 2026-12-11,
// "Refund thru Jan 14 + 12 seats"), and every follow-up door sells instead of sending people to a call: the Week 1 page
// links to the course page's checkout, the FAQ says to join, and the thank-you screen no longer promises an automatic
// Zoom email (Zoom links go out by hand).
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const bad = []

const offer = read('lib/courses/boc-offer.ts')
if (!/export const BOC_SEATS = 12\b/.test(offer)) bad.push('boc-offer.ts has no 12-seat constant')
// The date follows the Run: January 14 for the January Run, February 11 since the owner moved it to February 4 (LIVE-4611).
if (!/export const BOC_REFUND_LINE = 'Full refund through [A-Z][a-z]+ \d+, the end of Week 2\.'/.test(offer)) bad.push('boc-offer.ts has no refund-through-end-of-Week-2 line')

const kit = read('components/frequency/site/pages/courses/business-of-community.tsx')
if ((kit.match(/\{BOC_REFUND_LINE\}/g) || []).length < 3) bad.push('the course page shows the refund promise fewer than three times')
if ((kit.match(/BOC_SEATS\}/g) || []).length < 3) bad.push('the course page shows the seat count fewer than three times')
if (kit.includes('your Zoom details are on their way')) bad.push('the thank-you screen still promises an automatic Zoom email')

const week = read('components/frequency/site/pages/courses/course-week.tsx')
if (week.includes("'Book a call to join'")) bad.push('the Week 1 page still books a call instead of linking to checkout')
if (!week.includes("BOC_COURSE_PAGE = '/courses/business-of-community'")) bad.push('the Week 1 page does not link to the course page')

const faq = read('lib/page-editor/templates/business-of-community.ts')
if (faq.includes('we will get you in')) bad.push('the FAQ still says a call is the way in')
if (!faq.includes("q: 'What if it isn’t for me?'")) bad.push('the FAQ has no refund question')

if (bad.length) {
  console.error('LIVE-3660 FAIL\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log('LIVE-3660 PASS')
