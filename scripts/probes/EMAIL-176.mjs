// EMAIL-176: behind its switch, a Space's six Email places stand as a side nav beside the page (screen C02), with the
// tab strip kept for phones. Fails when SpaceEmailTabs only renders the strip.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []
const t = read('components/spaces/email/space-email-tabs.tsx')
if (!/envFlag\('EMAIL_FRAME_V2_ENABLED'\)/.test(t)) bad.push('no switch')
if (!/<nav data-email-frame-nav=""/.test(t)) bad.push('no side nav')
if (!/grid-template-columns:13rem minmax\(0,1fr\)/.test(t)) bad.push('the page does not get two columns')
if (!/className="lg:hidden"/.test(t)) bad.push('phones lose the tab strip')
if (!/EMAIL_FRAME_V2_ENABLED=/.test(read('.env.example'))) bad.push('switch not listed in .env.example')
if (bad.length) {
  console.error('EMAIL-176: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-176: Email has its side nav')
