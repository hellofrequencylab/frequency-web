// LIVE-4231: Own This Theme! sales can be refunded from /admin/money under the owner's rule (14 days, no published site
// wearing it), admin-gated, Stripe first. Before, a refund was SQL in the runbook.
import { readFileSync, existsSync } from 'node:fs'

const fails = []
const lib = existsSync('lib/theme/exclusive-refund.ts') ? readFileSync('lib/theme/exclusive-refund.ts', 'utf8') : ''
const action = existsSync('app/(main)/admin/money/theme-sale-actions.ts') ? readFileSync('app/(main)/admin/money/theme-sale-actions.ts', 'utf8') : ''
const page = readFileSync('app/(main)/admin/money/page.tsx', 'utf8')
if (!lib) fails.push('lib/theme/exclusive-refund.ts is missing')
if (!/REFUND_WINDOW_DAYS = 14\b/.test(lib)) fails.push('the refund window is not 14 days')
if (!/preferences->siteStyle->>theme/.test(lib)) fails.push('the refund does not check the published look')
if (lib && lib.indexOf('refunds.create') > lib.indexOf("status: 'refunded'")) fails.push('the row is marked refunded before Stripe refunds')
if (!/requireAdmin\('admin'\)/.test(action)) fails.push('the refund action is not gated to Site Admin')
if (!/<ThemeSalesSection/.test(page)) fails.push('/admin/money does not show Own This Theme! sales')
if (fails.length) {
  console.error('LIVE-4231 not done:\n  ' + fails.join('\n  '))
  process.exit(1)
}
console.log('LIVE-4231: theme sales are refundable from /admin/money under the 14-day rule')
