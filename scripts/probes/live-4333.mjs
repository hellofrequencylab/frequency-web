// LIVE-4333: /themes/craftsman is the full theme page (the layout Bold, Travel and the rest use) with real pictures of the theme's own
// surfaces, rendered from the real code: the Workshop kit Home, the story Spotlight, the house kit note and a Space page.
import { existsSync, readFileSync, statSync } from 'node:fs'

const fails = []
const data = readFileSync('lib/themes/theme-feature-data.ts', 'utf8')
if (!/id === 'craftsman'/.test(data) || !/^\s+craftsman: \{/m.test(data)) fails.push('/themes/craftsman is not a full theme page')
for (const shot of ['site', 'spot', 'spacedesk', 'email']) {
  const f = `public/brand/theme-pages/craftsman/${shot}.jpg`
  if (!existsSync(f) || statSync(f).size < 20000) fails.push(`no ${shot} picture`)
}
// Night (owner 2026-12-16 launch check: "Night shots if Night is offered"): the page offers the switch, the Night pictures exist, and the
// Night bands read ink on bone in Craftsman's own sheet (the shared sheet's light-on-pine band text read pale on Night's bone band).
if (!/craftsman: \{[\s\S]*?night: true[\s\S]*?\n {2}\},/.test(data)) fails.push('/themes/craftsman offers no Night switch')
for (const shot of ['site', 'spot', 'email']) {
  const f = `public/brand/theme-pages/craftsman/night/${shot}.jpg`
  if (!existsSync(f) || statSync(f).size < 20000) fails.push(`no Night ${shot} picture`)
}
const sheet = readFileSync('components/sites/craftsman-css.ts', 'utf8')
const shared = readFileSync('components/sites/aiden-tyack-css.ts', 'utf8')
if (!shared.includes(`[data-house-theme="aiden-tyack"][data-th="night"]`) || !shared.includes(' + WORKSHOP_NIGHT_BAND_CSS') || !/\[data-part="lead"\][^`]*var\(--at-on-band\)/.test(shared) || !/CRAFTSMAN_CSS = toCraftsmanScope\(AIDEN_TYACK_CSS\) \+ /.test(sheet)) fails.push('Night bands still draw light-on-pine text on the bone band')
if (!existsSync('scripts/render/craftsman-theme-page.render.tsx')) fails.push('the pictures have no render script')
if (fails.length) {
  console.error('LIVE-4333 not done:\n  ' + fails.join('\n  '))
  process.exit(1)
}
console.log('LIVE-4333: /themes/craftsman shows the real Craftsman pictures, Day and Night')
