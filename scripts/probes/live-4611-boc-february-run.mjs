// LIVE-4611: The Business of Community launch run moved to February 4 and its Founding Year deadline to January 31
// (owner card 2026-12-22, "Shift 4 weeks"). Fails while the offer, the Today card, the pricing line or the course
// template still promise "paid by December 31" or "live from January 7".
import { readFileSync } from 'node:fs'
const fail = (m) => { console.error(`LIVE-4611: ${m}`); process.exit(1) }
const read = (f) => readFileSync(f, 'utf8')
const offer = read('lib/courses/boc-offer.ts')
if (!/const BOC_BONUS_ENDS_MS = Date\.parse\('2027-02-01T08:00:00Z'\)/.test(offer)) fail('the live bonus does not run to the end of January 31')
if (!offer.includes('live from February 4, paid by January 31')) fail('the bonus label does not name February 4 and January 31')
if (!offer.includes('through February 11, the end of Week 2')) fail('the refund line is not on the February run')
const files = ['lib/courses/boc-offer.ts', 'lib/courses/boc-year-nudge.ts', 'components/frequency/site/pages/pricing/frequency-pricing.tsx',
  'components/frequency/site/pages/feature-builder/paid-step.tsx', 'lib/page-editor/templates/business-of-community.ts',
  'app/(main)/spaces/[slug]/welcome/page.tsx', 'app/(public)/founding/[plan]/page.tsx', 'content/help/spaces/beta-pricing.md']
const strings = (src) => (src.match(/(["'`])(?:\\.|(?!\1)[^\\\n])*\1/g) ?? []).join('\n')
for (const f of files) {
  const body = f.endsWith('.md') ? read(f) : strings(read(f))
  if (/paid by December 31|Pay by December 31|live from January 7|starts January 7|room January 7|Jan 7, 14/.test(body)) fail(`${f} still promises the January 7 run`)
}
console.log('LIVE-4611: the course run is February 4, the deadline January 31')
