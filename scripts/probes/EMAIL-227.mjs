// EMAIL-227: a scheduled Journey launch send is an ordinary Space email, so when the Space's Email app is on the
// launch card points at the app's Emails list. Fails when the page stops asking the app or the card drops the link.
import { readFileSync } from 'node:fs'
const page = readFileSync('app/(main)/journeys/[slug]/launch/page.tsx', 'utf8')
const ui = readFileSync('components/journey/v2/journey-launch.tsx', 'utf8')
const bad = []
if (!/space && \(await emailAppTakesOver\(space\.slug\)\) \? emailAppHref\(space\.slug, 'emails'\) : null/.test(page)) bad.push('the page does not ask the Email app')
if (!/emailHref,/.test(page)) bad.push('the page does not pass it')
if (!/\{done && access\.emailHref && \(\s*<Link href=\{access\.emailHref\}[\s\S]{0,200}See it in Email/.test(ui)) bad.push('no See it in Email link')
if (bad.length) {
  console.error('EMAIL-227: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-227: scheduled launch sends point at the Space Email app')
