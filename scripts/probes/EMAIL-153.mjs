// EMAIL-153: Email Results (plan 3.5, screens D8h / P8h). Fails when the Results view is missing behind the Home
// switch, when rows do not lead with what each email brought, or when automatic emails are not one row.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const core = read('lib/spaces/email-results-core.ts')
const page = read('app/(main)/spaces/[slug]/settings/email/page.tsx')
const bad = []
if (!/view === 'results'/.test(page) || !/loadEmailResults\(/.test(page)) bad.push('no Results view')
if (!/brought: o\.rsvps \+ o\.bookings \+ o\.joins \+ o\.purchases/.test(core)) bad.push('rows do not lead with what each email brought')
if (!/subject: 'Automatic emails'/.test(core)) bad.push('automatic emails are not one row')
if (!/label: 'Results'/.test(read('components/spaces/email/space-email-tabs.tsx'))) bad.push('no Results tab')
if (!read('lib/spaces/email-results-core.test.ts').includes('EMAIL-153')) bad.push('the EMAIL-153 test is missing')
if (bad.length) {
  console.error('EMAIL-153: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-153: Results lists every sent email, leading with what it brought')
