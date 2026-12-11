// LIVE-3534: GA4 keeps the source/medium of Frequency's own short links (frequ.co), in both the TS rule and the
// browser twin the GA head script runs, instead of filing every tap as "(direct)".
import { readFileSync } from 'node:fs'

const src = readFileSync('lib/analytics/sanitize.ts', 'utf8')
const pairs = ['local-groups/social', 'share/social', 'outreach/email', 'outreach/whatsapp', 'nextdoor/social', 'flyer/print', 'deal_email/founder_email']
const ts = src.match(/const pairs = \[([^\]]*)\]/)?.[1] ?? ''
const twin = src.match(/pairs=\[([^\]]*)\]/)?.[1] ?? ''
const fails = []
for (const p of pairs) {
  if (!ts.includes(`'${p}'`)) fails.push(`TS rule drops ${p}`)
  if (!twin.includes(`'${p}'`)) fails.push(`browser twin drops ${p}`)
}
if (fails.length) {
  console.error('LIVE-3534 FAIL\n- ' + fails.join('\n- '))
  process.exit(1)
}
console.log('LIVE-3534 ok: short-link source/medium pairs reach GA4')
