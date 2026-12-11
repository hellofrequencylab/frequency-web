// LIVE-3547: every anonymous funnel sender skips automated browsers (navigator.webdriver), as GA4 already does,
// so our own Playwright walks against production stop counting as builder visitors.
import { readFileSync } from 'node:fs'

const senders = [
  'components/frequency/site/pages/create-space/create-space-studio.tsx',
  'components/frequency/site/pages/feature-builder/feature-studio.tsx',
  'components/analytics/funnel-landing.tsx',
  'app/join/(induction)/feature-funnel.tsx',
]
const fails = []
let helper = ''
try { helper = readFileSync('lib/analytics/automated-browser.ts', 'utf8') } catch { /* missing */ }
if (!/webdriver === true/.test(helper)) fails.push('no isAutomatedBrowser helper reading navigator.webdriver')
for (const f of senders) {
  const src = readFileSync(f, 'utf8')
  if (!src.includes("from '@/lib/analytics/automated-browser'") || !/if \(isAutomatedBrowser\(\)\) return/.test(src)) fails.push(`${f} still posts from automated browsers`)
}
if (fails.length) {
  console.error('LIVE-3547 FAIL\n- ' + fails.join('\n- '))
  process.exit(1)
}
console.log('LIVE-3547 ok: automated browsers send no funnel signals')
