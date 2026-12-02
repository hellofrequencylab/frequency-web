// LIVE-2777: a Deal project's drawer leads with the deal. Owner ask 2026-12-02: "Clarify and minimize the
// options... Include a messaging box and function... Make sure Vera has analyzed each deal and has a
// message ready to send". Fails on the tree before: the deal sat under a Stage select and a "Save deal"
// button, the email hid behind a "Draft email" button, and a deal showed every project field at once.
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const dir = 'app/(main)/spaces/[slug]/settings/calendar/'
const section = read(dir + 'project-deal-section.tsx')
if (!/data-deal-stages/.test(section) || !/aria-pressed=\{s\.id === current\}/.test(section)) bad.push('the deal has no row of stage chips')
if (/Save deal/.test(section)) bad.push('the deal still asks for a separate "Save deal" press')
if (!/<DealEmailComposer\b/.test(section)) bad.push('the message box is not on the deal')
const composer = read(dir + 'deal-email-composer.tsx')
if (/'Draft email'/.test(composer)) bad.push('the message box still hides behind a "Draft email" button')
if (!/writeWithVera\(\)\s*\n\s*\}\)/.test(composer)) bad.push('the message box does not open with Vera\'s draft')
const drawer = read(dir + 'plan-drawer.tsx')
if (!/data-plan-deal-details/.test(drawer) || !/\{!isDeal && scheduleEl\}/.test(drawer)) bad.push('a deal still shows every project field at once')

if (bad.length) {
  console.error(bad.map((b) => `✗ ${b}`).join('\n'))
  process.exit(1)
}
console.log('✓ LIVE-2777: a deal leads with stage chips, its money and a message box holding Vera\'s draft')
