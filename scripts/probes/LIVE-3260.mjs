// LIVE-3260: /themes/travel is the full theme page (the layout Bold, Wildheart and Mindless use) with real pictures of the Travel
// website, Spotlight, Space and email, in Day and in Night. Fails on base, where Travel draws the generic kit page and every
// picture slot reads "picture on the way".
import { readFileSync, existsSync } from 'node:fs'

const read = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : '')
const fail = []
const data = read('lib/themes/theme-feature-data.ts')
const preview = read('components/frequency/site/pages/themes/theme-feature-preview.tsx')
const feature = read('components/frequency/site/pages/themes/frequency-theme-feature.tsx')

if (!/isThemeFeatureId = [^\n]*id === 'travel'/.test(data) || !/\n {2}travel: \{\n\s+id: 'travel',/.test(data)) fail.push('Travel still draws the generic kit page, with empty picture slots')
for (const shot of ['site', 'spot', 'spacedesk', 'email', 'night/site', 'night/spot', 'night/email']) {
  const file = `public/brand/theme-pages/travel/${shot}.jpg`
  // A real render is tens of kilobytes; a placeholder would be far smaller.
  if (!existsSync(file) || readFileSync(file).length < 20000) fail.push(`the Travel theme page has no ${shot} picture`)
}
if (!/night: true/.test(data) || !/themeFeatureShot\(theme, def\.shot, night\)/.test(preview) || !/aria-label="Day or Night"/.test(preview)) fail.push('the preview cannot switch Travel between Day and Night')
if (!/\.\.\.TRAVEL_KIT_INDEX\]\.filter/.test(feature)) fail.push('the full theme page does not list the Travel kit')
if (!/copy\.pages \?\? PAGES/.test(feature) || !/\['Trips', /.test(data)) fail.push('the page lists the common six pages, not the pages the Travel kit ships')
if (fail.length) {
  console.error(fail.map((f) => `✗ ${f}`).join('\n'))
  process.exit(1)
}
console.log('✓ /themes/travel is the full theme page with real Day and Night pictures')
