// LIVE-4070: The Business of Community page sells as one ladder (owner 2026-12-16): while a Founding Year includes the
// course, the first button is the Year, the course alone is the second, an honest struck anchor sits under them, and
// the course buyer's thank-you offers the Year for the difference. Numbers come from the catalog modules.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const bad = []

const page = read('components/frequency/site/pages/courses/business-of-community.tsx')
const ctas = page.match(/<div className="ctas">[\s\S]*?<\/div>/g) ?? []
if (ctas.length < 2 || !ctas.every((c) => /<YearFirst \/>\s*<SaveSeat \/>/.test(c))) bad.push('the hero and closer do not lead with the Year, then the course alone')
if (!page.includes('Get it with a Founding Year, {ladder.yearPrice}')) bad.push('no Founding Year button')
if (!page.includes('`Course only, ${BOC_PRICE}`')) bad.push('the course button is not labelled Course only')
if (!/<s>\{ladder\.anchor\}<\/s>/.test(page) || !page.includes('Save{\' \'}')) bad.push('no struck anchor with the saving spelled out')
if (!page.includes('doneExtra=') || !page.includes('Add a year of Business for {ladder.addYear}')) bad.push('the thank-you does not offer the Year for the difference')
const ladder = read('lib/courses/boc-ladder.ts')
if (!ladder.includes('FOUNDING_YEAR.renewalCents.business + BOC_CREDIT_CENTS') || !ladder.includes('creditedYearCents(year)')) bad.push('the ladder numbers are not read from the catalog')
if (!read('app/(main)/marketplace/buy-button.tsx').includes('doneExtra?: ReactNode')) bad.push('the buy button cannot carry a next step')

if (bad.length) {
  console.error('LIVE-4070 FAIL\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log('LIVE-4070 PASS')
