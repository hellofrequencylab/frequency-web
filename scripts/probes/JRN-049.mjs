// JRN-049 (owner 2026-12-15: "Set up best practice refund plan"). Every sold Journey states a refund plan
// where the buyer decides: the host's own promise when they wrote one, the Business of Community's dated
// line, else full refund through Week 2 for a live Journey and 14 days for a self-paced one. A free
// Journey says nothing. Fails when a sold Journey with no host promise goes back to saying nothing.
import fs from 'node:fs'

const read = (p) => (fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '')
const fail = (m) => { console.error(`JRN-049: ${m}`); process.exit(1) }

const plan = read('lib/journeys/refund-plan.ts')
if (!/Full refund through the end of Week 2/.test(plan)) fail('a live Journey has no default refund window.')
if (!/Full refund within 14 days of buying/.test(plan)) fail('a self-paced Journey has no default refund window.')
if (!/if \(input\.guarantee\) return input\.guarantee/.test(plan)) fail("the host's own promise does not win.")
if (!/if \(!input\.sold\) return ''/.test(plan)) fail('a free Journey would show a refund line.')

for (const [file, sold] of [['app/(main)/journeys/[slug]/page.tsx', 'sold: !!rawOffer'], ['components/marketplace/journey-sales-body.tsx', 'sold: !!offer']]) {
  const src = read(file)
  if (!src.includes('journeyRefundLine({') || !src.includes(sold)) fail(`${file} does not show the refund plan.`)
  if (!src.includes('BOC_REFUND_LINE')) fail(`${file} drops the Business of Community dated line.`)
}
console.log('JRN-049: ok')
