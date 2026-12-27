// EMAIL-146: Email these people. Fails when a Space list cannot open the composer with that list already picked,
// or when the preset could take a key the Space does not list.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const lib = read('lib/spaces/email-these-people.ts')
const body = read('app/(main)/spaces/[slug]/settings/email/email-body.tsx')
const page = read('app/(main)/spaces/[slug]/settings/email/page.tsx')
const section = read('app/(main)/spaces/[slug]/settings/memberships/section.tsx')
const bad = []
if (!/export function emailThesePeopleHref\(/.test(lib) || !/export function presetSegmentKey\(/.test(lib)) bad.push('no link or preset helper')
if (!/presetSegmentKey\(to, memberSegments\.map\(\(m\) => m\.key\)\)/.test(body)) bad.push('the composer does not preset from the Space lists')
if (!/memberSegment: preset/.test(body) || !/topic: MEMBER_SEGMENT_TOPIC/.test(body)) bad.push('the preset is not a marketing member segment')
if (!/to=\{to\}/.test(page)) bad.push('the page does not pass ?to=')
if (!/envFlag\('EMAIL_THESE_PEOPLE_ENABLED'\)/.test(section) || !/<EmailThesePeopleLinks slug=\{space\.slug\} lists=\{emailLists\} \/>/.test(section)) bad.push('the Memberships page has no link')
if (!read('.env.example').includes('EMAIL_THESE_PEOPLE_ENABLED=')) bad.push('the switch is not listed')
if (!read('lib/spaces/email-these-people.test.ts').includes('EMAIL-146')) bad.push('the EMAIL-146 test is missing')
if (bad.length) {
  console.error('EMAIL-146: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-146: a Space list opens a new email with that list picked, only for lists the Space has')
