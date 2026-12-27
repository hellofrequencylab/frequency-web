// EMAIL-177: Email Home follows screen D1: New email sits in the page header, Needs you always shows (calm when
// empty, failed sends as a row), and Sequences running is listed. Fails on the old Home.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []
const home = read('components/spaces/email/email-home.tsx')
if (/title="New email"/.test(home)) bad.push('Home still has a New email heading')
if (!/Nothing needs you right now/.test(home)) bad.push('no calm Needs you state')
if (!/Sequences running/.test(home)) bad.push('no Sequences running')
if (/aria-labelledby="email-home-failed"/.test(home)) bad.push('a failed send is still its own card')
if (!/sequences: sequenceRows/.test(read('lib/spaces/email-home.ts'))) bad.push('Home does not read sequences')
if (!/EMAIL-177 \(D1\): New email sits in the page header/.test(read('app/(main)/spaces/[slug]/settings/email/page.tsx'))) bad.push('New email is not in the header')
if (bad.length) {
  console.error('EMAIL-177: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-177: Email Home follows D1')
