// LIVE-2740: Founding recognition is permanent through renewal, cancel, lapse and rejoin, and only a full
// refund or a lost chargeback of the earning purchase takes it away. The paid terms (locked rate, locked
// take rate, the Founding Year fee perk) still end on a lapse. The cutoff is the beta END DATE, not the
// operator's beta_grace feature window. Fails on the tree before the fix: the grant read beta_grace, a lapse
// cleared the badge, and no refund or dispute path touched founding_members.
import { existsSync, readFileSync } from 'node:fs'

const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const bad = []

const grant = read('lib/billing/beta-founding.ts')
if (/getBetaGrace/.test(grant)) bad.push('the founding grant still reads pricing_settings.beta_grace for its cutoff')
if (!/FOUNDING_CUTOFF_MS/.test(grant)) bad.push('the founding grant does not use FOUNDING_CUTOFF_MS (BETA_ENDS_ON)')

const life = read('lib/founding/lifecycle.ts')
if (!life.includes('FOUNDING_CUTOFF_MS = Date.parse(LAUNCH_AT)')) bad.push('lib/founding/lifecycle.ts does not derive the cutoff from BETA_ENDS_ON')
for (const fn of ['foundingRecognized', 'foundingPaidTermsActive', 'isFullRefund', 'isLostChargeback', 'isEarningInvoice', 'earnedOffStripe']) {
  if (!new RegExp(`export function ${fn}\\b`).test(life)) bad.push(`lifecycle.ts lacks ${fn}`)
}

const status = read('lib/founding/status.ts')
const lapse = status.slice(status.indexOf('export async function lapseFoundingStatus'), status.indexOf('export async function revokeFoundingRecognition'))
if (!lapse) bad.push('lapseFoundingStatus or revokeFoundingRecognition is missing')
if (/clearFoundingMemberFlag/.test(lapse)) bad.push('a lapse still clears profiles.is_founding_member (the badge)')
if (!/metaWithKeptOnLapse/.test(lapse)) bad.push('a lapse does not record that the badge was kept')
if (/r\.status === 'active' && typeof r\.(profile|space)_id/.test(status) || /function isActiveFoundingBusiness/.test(status)) bad.push('a badge reader still requires status=active')
if (!/existing\.revoked\) return ok\(\{ granted: 0 \}\)/.test(status)) bad.push('the grant does not refuse a revoked row (revocation is not sticky)')
if (!/isRecognitionRevoked/.test(read('lib/billing/founding-year-record.ts'))) bad.push('the Founding Year recorder can re-activate a revoked row')

const hook = read('app/api/webhooks/stripe/route.ts')
if (!/revokeFoundingOnRefund\(charge\)/.test(hook)) bad.push('charge.refunded does not revoke founding status')
if (!/revokeFoundingOnChargeback\(/.test(hook)) bad.push('charge.dispute.closed does not revoke founding status')

if (!existsSync('lib/founding/lifecycle.test.ts')) bad.push('the state table has no test')

if (bad.length) {
  console.error(bad.map((b) => `✗ ${b}`).join('\n'))
  process.exit(1)
}
console.log('✓ LIVE-2740: Founder badge is permanent until a full refund or lost chargeback; paid terms still end on lapse')
