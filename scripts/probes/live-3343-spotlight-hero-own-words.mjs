// LIVE-3343: a Space's live themed Spotlight (the default New World look, no links yet) showed every stranger the kit's
// template hero, "Your street · Your City / Say what happens here and who it is for.", and on Services a sample business,
// "Good work, done right.". Fails while a live Spotlight can still draw a kit's hero words instead of the Space's own.
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const overlay = read('lib/spotlight/space-kit-page.ts')
if (!/export function spaceHero</.test(overlay)) bad.push('there is no spaceHero rule')
if (!/\.\.\.\(content\.hero \? \{ hero: spaceHero\(content\.hero, facts\) \} : \{\}\)/.test(overlay)) bad.push('overlaySpaceOnKit keeps the kit\'s hero words')
for (const f of ['lib/spotlight/mindless-space-page.ts', 'lib/spotlight/cyberwitch-space-page.ts']) {
  if (!/hero: spaceHero\(c\.hero,/.test(read(f))) bad.push(`${f} keeps the kit's hero words`)
}
if (!/place: space\.city \?\? null/.test(read('components/spotlight/themed-space-spotlight.tsx'))) bad.push('the live Spotlight does not pass the Space\'s town to the hero')

if (bad.length) {
  console.error('LIVE-3343 FAIL:\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log('LIVE-3343 ok: a live themed Spotlight hero says the Space\'s own line and town, never the kit\'s words')
