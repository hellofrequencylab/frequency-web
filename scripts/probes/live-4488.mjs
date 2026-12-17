// LIVE-4488: /themes/boutique is the full theme page Craftsman and Alloy have (the layout Bold, Travel and the rest use), not the
// generic kit page, with real pictures of Boutique's own website (Linen and Evening), Spotlight, Space and email.
import { existsSync, readFileSync, statSync } from 'node:fs'

const fails = []
const data = readFileSync('lib/themes/theme-feature-data.ts', 'utf8')
if (!/id === 'boutique'/.test(data) || !/^\s+boutique: \{/m.test(data)) fails.push('/themes/boutique still draws the generic kit page')
if (!/boutique: \{[\s\S]*?night: true[\s\S]*?\n {2}\},/.test(data)) fails.push('/themes/boutique offers no Linen and Evening switch')
for (const shot of ['site', 'spot', 'spacedesk', 'email', 'night/site', 'night/spot', 'night/email']) {
  const f = `public/brand/theme-pages/boutique/${shot}.jpg`
  if (!existsSync(f) || statSync(f).size < 20000) fails.push(`no ${shot} picture`)
}
if (!existsSync('scripts/render/boutique-theme-page-shots.mjs')) fails.push('the pictures have no render script')
if (fails.length) {
  console.error('LIVE-4488 not done:\n  ' + fails.join('\n  '))
  process.exit(1)
}
console.log('LIVE-4488: /themes/boutique is the full theme page with Boutique’s own pictures, Linen and Evening')
