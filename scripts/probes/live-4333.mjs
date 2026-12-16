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
if (!existsSync('scripts/render/craftsman-theme-page.render.tsx')) fails.push('the pictures have no render script')
if (fails.length) {
  console.error('LIVE-4333 not done:\n  ' + fails.join('\n  '))
  process.exit(1)
}
console.log('LIVE-4333: /themes/craftsman shows the real Craftsman pictures')
