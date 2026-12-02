// EMAIL-098: The Business of Community reads $398 (or included with a Founding Year paid by December 31) and its
// buttons book the 10-minute creator call; /pricing names the course bonus and the call (owner ruling 2026-12-01).
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const bad = []

const offer = read('lib/courses/boc-offer.ts')
if (!offer.includes("BOC_PRICE = '$398'")) bad.push('the course price is not $398')
const kit = read('components/frequency/site/pages/courses/business-of-community.tsx')
if (!kit.includes('href={CREATOR_CALL_URL}')) bad.push('the course page button does not book the creator call')
if (/Free for anyone|Free launch workshop|className="boc-chip boc-chip-g">Free</.test(kit)) bad.push('the course page still says the workshop is free')
const route = read('app/(marketing)/courses/business-of-community/page.tsx')
if (route.includes('free core training') || /free: true/.test(route)) bad.push('the course route title or schema still says free')
if (read('lib/page-editor/templates/business-of-community.ts').includes("a: 'Nothing. The workshop is free for anyone.")) bad.push('the FAQ still says the workshop costs nothing')
const pricing = read('components/frequency/site/pages/pricing/frequency-pricing.tsx')
if (!pricing.includes('bocBonusLive()') || !pricing.includes('href={CREATOR_CALL_URL}')) bad.push('/pricing does not name the course bonus and the call')

if (bad.length) {
  console.error('EMAIL-098 FAIL\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log('EMAIL-098 PASS')
