// LIVE-3917. Pins the consequence: a Space's grouped Book page reads as a service menu. Before, Shear Karma's 32
// services drew as 32 tall identical boxes, two by two, with a row of chips at the top that scrolled away. Now each
// group is a numbered section of one-line rows (name, length, dotted leader, price, arrow), a rail of the groups
// follows the reader, a free ungrouped service (the consultation) leads as the first step, and the page opens with
// an eyebrow, an accented title and a lead line.
import { existsSync, readFileSync } from 'node:fs'
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const menu = read('components/spaces/booking-service-menu.tsx')
const member = read('components/spaces/booking-service-member.tsx')
const page = read('components/sites/site-page.tsx')
const shear = read('components/sites/shear-css.ts')
const checks = [
  [/data-service-row/.test(menu) && /data-service-leader/.test(menu), 'services in a group are not menu rows'],
  [/aria-current=\{active === g\.id/.test(menu) && /IntersectionObserver/.test(menu), 'the group rail does not follow the reader'],
  [/export function splitLead/.test(member) && /<ServiceMenu groups=\{rest\} lead=\{lead\}/.test(member), 'a free ungrouped service does not lead the menu'],
  [/data-site-book-head/.test(page) && /Book a time <em>with \{brandName\}\.<\/em>/.test(page), 'the Book page opens with a bare title'],
  [/\[data-service-row\]\{/.test(shear) && /\[data-book-lead-card\]\{/.test(shear) && /\[data-booking-slot\]\{/.test(shear), 'Shear does not dress the menu, the lead or the times'],
]
const fails = checks.filter(([ok]) => !ok).map(([, why]) => why)
if (fails.length) {
  console.error(`LIVE-3917 failing: ${fails.join('; ')}`)
  process.exit(1)
}
console.log('LIVE-3917 ok: the grouped Book page reads as a service menu')
