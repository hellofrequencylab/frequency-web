// LIVE-3050 (owner 2026-12-03: "Business is not grandfathered in at $49 unless they pay the full year / founding
// rate"; card "Stop the monthly lock"; "Do what's best" on the remaining lines): only a paid Founding Year locks a
// price. Billing records no locked price for a monthly Founding Business, and no page promises a monthly lock.
import { readFileSync } from 'node:fs'

const read = (f) => readFileSync(f, 'utf8')
const bad = []
const record = read('lib/billing/founding-month-record.ts')
if (/FOUNDING_MONTH\.monthlyRateCents/.test(record)) bad.push('a monthly Founding Business claim still records a locked $49 rate')
const reconcile = read('lib/billing/space-subscriptions.ts')
if (!/isFoundingMonthMetadata\(/.test(reconcile) || !/lockedPriceId: null/.test(reconcile)) bad.push('a monthly Founding Business subscription still stores a locked price id')
const notes = read('lib/pricing/beta.ts') + read('lib/pricing/pricing-grid.ts') + read('lib/pricing/member-pricing.ts')
if (/rate stays yours as long as you keep the plan|Yours for as long as you keep the plan|price is yours for as long as you keep the plan/.test(notes)) bad.push('a pricing note still promises a lock without the Founding Year')
if (/The price you start on is yours for as long as you keep the plan/.test(read('components/pricing/member-pricing-box.tsx'))) bad.push('the member pricing box still promises every plan a locked price')
if (/\['Locked', 'For as long as you keep the plan'\]/.test(read('components/frequency/site/pages/pricing/frequency-pricing.tsx'))) bad.push('/pricing still marks a monthly price as locked')
for (const f of [
  'components/frequency/site/pages/home/frequency-home.tsx',
  'components/frequency/site/pages/spaces/frequency-spaces.tsx',
  'components/frequency/site/pages/feature-builder/paid-step.tsx',
  'lib/page-editor/templates/how-to-build-community.ts',
]) {
  if (/Lock in the Founding price (through|while)/.test(read(f))) bad.push(`${f} still says to lock in the Founding price without paying the Founding Year`)
}
if (/grandfathered at its rate for as long as it keeps the plan/.test(read('app/(main)/admin/pricing/pricing-console.tsx'))) bad.push('the admin console still says every Founding Business is grandfathered')

if (bad.length) {
  console.error(`LIVE-3050 open:\n - ${bad.join('\n - ')}`)
  process.exit(1)
}
console.log('LIVE-3050 holds: only a paid Founding Year locks a price, in billing and in every line that promises one.')
