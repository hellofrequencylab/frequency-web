// EMAIL-172: with the tabbed Email and the new writer on, New email opens only the writer. The setup cards and the
// numbers must still be somewhere: the Space address and opted-out list on Settings, delivery and sends on Results.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []
const body = read('app/(main)/spaces/[slug]/settings/email/email-body.tsx')
const page = read('app/(main)/spaces/[slug]/settings/email/page.tsx')
if (!/const writerOnly = envFlag\('EMAIL_HOME_V2_ENABLED'\) && envFlag\('EMAIL_EDITOR_V2_ENABLED'\)/.test(body)) bad.push('no writer-only view')
if (!/\{!writerOnly && identitySetup\}/.test(body)) bad.push('setup cards still sit above the writer')
if (!/\{!writerOnly && \(/.test(body)) bad.push('panels and list still sit under the writer')
const settings = page.slice(page.indexOf("view === 'settings'"), page.indexOf("view === 'home'"))
if (!/spaceInboxCard\(/.test(settings) || !/<SuppressionList/.test(settings)) bad.push('Settings is missing the Space address or opted-out list')
const results = page.slice(page.indexOf("view === 'results'"), page.indexOf("view === 'audiences'"))
if (!/<AnalyticsPanel/.test(results) || !/<RecentSends/.test(results)) bad.push('Results is missing delivery numbers or recent sends')
if (bad.length) {
  console.error('EMAIL-172: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-172: New email opens straight onto the writer')
