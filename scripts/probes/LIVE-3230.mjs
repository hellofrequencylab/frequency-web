// LIVE-3230: the Travel theme is registered from the owner's Claude Design export "Travel Design System": every token of
// tokens/colors.css, typography.css and base.css ported line for line under --tv-, scoped to its own root (Day root, Night on
// data-time, the deep ground flip), Funnel faces self-hosted, contract mapped and pinned. It was held back until its kit landed and is offered to every Space since LIVE-3245.
import { readFileSync, existsSync } from 'node:fs'

const read = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : '')
const json = (path) => (existsSync(path) ? JSON.parse(read(path)) : {})
const fail = []
const tokens = read('lib/theme/travel.ts')
const css = tokens.match(/export const TRAVEL_TOKENS_CSS = `([\s\S]*?)`\n/)?.[1] ?? ''
const names = [...(tokens.match(/export const TRAVEL_TOKEN_NAMES = \[([\s\S]*?)\] as const/)?.[1] ?? '').matchAll(/"(--tv-[a-z0-9-]+)"/g)].map((m) => m[1])
const declared = new Set([...css.matchAll(/(--tv-[a-z0-9-]+)\s*:/g)].map((m) => m[1]))
const style = read('lib/theme/site-style.ts')
const skin = read('components/sites/travel-css.ts')
const fonts = read('components/sites/travel-fonts.ts')
const contract = json('lib/theme/block-contract-map.json')
const editor = json('lib/sites/editor/theme-contract.json')
const manifest = json('lib/themes/manifests/travel.manifest.json')
const state = read('lib/sites/editor/state.ts')

if (names.length !== 107 || new Set(names).size !== 107) fail.push(`expected the export's 107 tokens; found ${names.length}`)
if (names.some((n) => !declared.has(n))) fail.push('a design token is named but never declared')
// A sample of the export's exact values, Day, Night and the deep ground.
for (const line of ['--tv-paper-100:#FAF4EC', '--tv-lagoon-700:#0B5A62', '--tv-coral-600:#C8402A', '--tv-action-primary:var(--tv-coral-600)', '--tv-photo-scrim:#140E0A', '--tv-accent:#5FD0CC', '--tv-action-primary-text:#1A1410', '--tv-ground:var(--tv-surface-deep)', '--tv-radius-card:24px', '--tv-display-xl:clamp(46px,8.4vw,128px)', '--tv-tracking-display:-.035em', '--tv-dur-route:1400ms'])
  if (!css.includes(line)) fail.push(`${line} is not ported as the export writes it`)
if (!css.includes('[data-house-theme="travel"][data-time="night"]')) fail.push('the Night register is not drawn')
if (!css.includes('[data-house-theme="travel"] [data-ground="deep"]')) fail.push('the deep ground flip is not drawn')
if (/:root\s*[,{]/.test(css.replace(/\/\*[\s\S]*?\*\//g, '')) || /@import/.test(css)) fail.push('the token sheet leaks through :root or still imports Google Fonts')
if (!/var\(--font-tv-display,'Funnel Display'\)/.test(css) || !/Funnel_Display/.test(fonts) || !/Funnel_Sans/.test(fonts)) fail.push('the Funnel faces are not self-hosted and bound')
// Released by LIVE-3245: Travel is a public theme, so it is on no private list.
if (/travel: \[/.test(style) || /RETIRED_FROM_PICKERS[^\n]*'travel'/.test(style)) fail.push('Travel is public since LIVE-3245 and must not sit on a private list')
if (Object.keys(contract.themes?.travel?.names ?? {}).length !== 45 || Object.keys(contract.themes?.travel?.pinned ?? {}).length !== 45) fail.push('the block contract does not map and pin all 45 core tokens')
if (!editor.themes?.Travel) fail.push('the editor theme contract has no Travel entry')
if (manifest.id !== 'travel' || manifest.offered !== true) fail.push('the manifest must name travel and say it is offered')
if (!/WEBSITE_THEMES_LIVE[^\n]*'Travel'/.test(state)) fail.push('a published Travel site is not served')
if (!skin.includes('--tv-role-') || !skin.includes('SERVICES_CSS')) fail.push('native role blocks are not restyled through the theme')
if (!existsSync('public/sites/travel/photos/cove.webp') || !existsSync('public/sites/travel/textures/grain.webp')) fail.push('the export photos and grain are not in public/sites/travel')
if (fail.length) {
  console.error(fail.map((f) => `✗ ${f}`).join('\n'))
  process.exit(1)
}
console.log('✓ LIVE-3230: 107 Travel tokens (Day, Night, deep ground) ported under --tv-, Funnel faces self-hosted, 45 core mappings pinned, offered to every Space')
