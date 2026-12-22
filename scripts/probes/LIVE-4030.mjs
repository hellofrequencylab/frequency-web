// LIVE-4030: The Business of Community is included with any Founding Year AND with a Collective plan; monthly Business
// pays $398 (owner card 2026-12-16, "Included; monthly Business pays $398"). A paid Collective checkout seats its
// owner in the course from both settlement paths, and the price line names Collective.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const bad = []

const rec = read('lib/billing/founding-year-record.ts')
if (!/export async function recordCollectiveCourseSeatFromSession/.test(rec)) bad.push('no Collective course seat recorder')
if (!/meta\.plan !== 'collective' && meta\.plan !== 'nonprofit_collective'/.test(rec)) bad.push('the recorder does not limit itself to Collective')
if (!/s\.payment_status !== 'paid'/.test(rec.slice(rec.indexOf('recordCollectiveCourseSeatFromSession')))) bad.push('the recorder does not require a paid session')
if (!read('app/api/webhooks/stripe/route.ts').includes('await recordCollectiveCourseSeatFromSession(s)')) bad.push('the webhook does not seat Collective buyers')
if (!read('lib/billing/space-plan-checkout.ts').includes('await recordCollectiveCourseSeatFromSession(session)')) bad.push('the on-page settle does not seat Collective buyers')
const offer = read('lib/courses/boc-offer.ts')
// The deadline follows the Run (December 31, then January 31 since LIVE-4611).
if (!/included with a Founding Year or a Collective plan paid by [A-Z][a-z]+ \d+/.test(offer)) bad.push('the price line does not name Collective')

if (bad.length) {
  console.error('LIVE-4030 FAIL\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log('LIVE-4030 PASS')
