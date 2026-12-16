// LIVE-4284: the public Co-Work theme gets its Spotlight: Meld's six phone looks wearing the Space's own name, logo and
// tagline, with neutral doors and the Space's real gatherings on Calendar first.
import { readFileSync, existsSync } from 'node:fs'

const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const layouts = read('lib/spotlight/layouts.ts')
const themed = read('components/spotlight/themed-space-spotlight.tsx')
const kit = read('components/spotlight/cowork-kit-layouts.tsx')
const fails = []
if (!/cowork: LAYOUT_BLURBS\.map/.test(layouts)) fails.push('Co-Work offers no Spotlight looks')
if (!/cowork: 'cowork'/.test(layouts)) fails.push('a Co-Work Space does not wear its looks')
if (!/'cowork-kit:'/.test(layouts)) fails.push('Co-Work looks are not kept out of member Spotlights')
if (!/theme === 'cowork'[\s\S]*CoworkKitSpotlightLayout/.test(themed)) fails.push('the Space Spotlight does not draw the Co-Work looks')
if (!/sp__name">\$\{esc\(c\.name\)\}/.test(kit)) fails.push('the looks do not carry the Space name')
if (!/\/sites\/cowork\/illustrations\//.test(kit)) fails.push('the looks still point at Meld illustrations')
if (fails.length) {
  console.error('LIVE-4284 not done:\n  ' + fails.join('\n  '))
  process.exit(1)
}
console.log('LIVE-4284: Co-Work Spotlight looks wear the Space, not Meld')
