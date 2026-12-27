// EMAIL-156: Email tabs, old pages inside the one model (plan 3.7). Fails when the strip under the Home switch
// is not the six tabs, or when the Design, Style or Automation pages do not land inside them.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const tabs = read('components/spaces/email/space-email-tabs.tsx')
const bad = []
const home = tabs.slice(tabs.indexOf('function homeTabs'), tabs.indexOf('export function SpaceEmailTabs'))
if (/label: 'Design'|label: 'Style'/.test(home) || !/label: 'Settings'/.test(home)) bad.push('the strip is not the six tabs')
for (const p of ['app/(main)/spaces/[slug]/marketing/page.tsx', 'app/(main)/spaces/[slug]/settings/email-style/page.tsx']) {
  if (!/view=\{envFlag\('EMAIL_HOME_V2_ENABLED'\) \? 'settings' : undefined\}/.test(read(p))) bad.push(`${p} does not light Settings`)
}
if (!/<SpaceEmailTabs slug=\{slug\} view="sequences" \/>/.test(read('app/(main)/spaces/[slug]/settings/automation/page.tsx'))) bad.push('Automation does not light Sequences')
if (!read('components/spaces/email/space-email-tabs.test.tsx').includes('EMAIL-156')) bad.push('the EMAIL-156 test is missing')
if (bad.length) {
  console.error('EMAIL-156: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-156: six Email tabs; Design, Style and Automation land inside them')
