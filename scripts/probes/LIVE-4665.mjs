// LIVE-4665: member page titles carry the design's serif accent, and the small polish found on the
// 2026-12-23 visual walk (loading heads match their pages, no icons inside titles, sentence-case
// buttons, the Journeys search bar sits off the heading).
// Run: node scripts/probes/LIVE-4665.mjs
import fs from 'node:fs'

const read = (f) => fs.readFileSync(f, 'utf8')
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '')
const bad = []
const heading = read('components/templates/page-heading.tsx')
if (!/export function accentTitle\(/.test(heading)) bad.push('PageHeading has no accentTitle')
if (!/accent \? accentTitle\(title\) : title/.test(heading)) bad.push('PageHeading does not accent its title')
if (!/accent=\{false\}/.test(read('components/templates/wizard-shell.tsx'))) bad.push('the wizard shell is not kept plain')
if (!/accentTitle\(content\.title\)/.test(read('components/frequency/members/events/events-body.tsx'))) bad.push('the Events head has no accent')
if (!/accentTitle\(title\)/.test(read('components/frequency/members/utility-states.tsx'))) bad.push('utility state heads have no accent')
if (/<QrCode/.test(read('app/(main)/codes/page.tsx'))) bad.push('/codes still puts an icon inside its title')
if (/<Nfc/.test(read('app/(main)/crew/card/page.tsx'))) bad.push('/crew/card still puts an icon inside its title')
if (!/picked up\./.test(read('app/(main)/orders/loading.tsx'))) bad.push('the Orders loading head does not match the page')
const labels = [
  ['components/widgets/lead/lead-spaces.tsx', 'Create a Space'],
  ['components/studio/journey/new-journey-button.tsx', 'New Journey'],
  ['components/compose/invite-member-compose.tsx', 'Invite member'],
  ['app/(main)/settings/profile/page.tsx', 'Edit profile'],
]
for (const [f, label] of labels) if (!read(f).includes(label)) bad.push(`${f} does not say "${label}"`)
if (!/\[data-kit="members"\] \.fqm-tools\{display:flex/.test(strip(read('app/themes/frequency/members-ui.css')))) bad.push('.fqm-tools does not load with the shell (Journeys search sits on the heading)')
if (bad.length) {
  console.error('LIVE-4665 FAIL\n - ' + bad.join('\n - '))
  process.exit(1)
}
console.log('LIVE-4665 OK: member titles carry the serif accent; polish in place')
