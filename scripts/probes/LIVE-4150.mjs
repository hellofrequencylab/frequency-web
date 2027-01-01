// LIVE-4150: the course push for the Founding Year (owner 2026-12-16). A Space owner without a Founding Year sees one
// card on Today until December 31 that a Year paid by then seats them in the live January Run, and the course page
// says how many seats are left from real enrolments once five or fewer remain.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const bad = []

const nudge = read('lib/courses/boc-year-nudge.ts')
if (!nudge.includes('const stage = bocBonusStage(nowMs)') || !nudge.includes('if (!stage) return null') || !nudge.includes("stage === 'recordings'")) bad.push('Today must follow both bonus stages')
if (!nudge.includes('FOUNDING_YEAR.priceCents.business') || !nudge.includes('BOC_PRICE')) bad.push('the Today card types its prices')
if (!nudge.includes('if (hasFoundingYear) return null')) bad.push('the Today card shows to a Space that already holds a Year')

const today = read('app/(main)/spaces/[slug]/settings/today/page.tsx')
if (!today.includes('data-boc-year-nudge') || !today.includes('!staffViewing && bocYearNudge(')) bad.push('Today does not show the card to owners only')

const route = read('app/(marketing)/courses/business-of-community/page.tsx')
if (!route.includes('seatLine(offer)') || !route.includes('seats={seats}')) bad.push('the course page does not read seats from real enrolments')
const page = read('components/frequency/site/pages/courses/business-of-community.tsx')
if (!page.includes('{seatsNote}') || !page.includes("seats === 'Full'")) bad.push('the course page does not say the seats left')

if (bad.length) {
  console.error('LIVE-4150 FAIL\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log('LIVE-4150 PASS')
