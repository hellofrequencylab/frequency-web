// LIVE-3234: a Space that wears Travel gets the export's twelve pages built from the Travel block family, and a published Travel
// site draws through the kit: its own skin on the public site and the editor canvas, the Travel header, footer and phone book
// bar as the site chrome, Day or Night from the register dial, and trips, rooms, prices and notes read from real rows only.
import { readFileSync, existsSync } from 'node:fs'

const read = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : '')
const fail = []
const kit = read('lib/sites/kits/travel-variants.ts')
const registry = read('lib/sites/kits/registry.ts')
const from = read('lib/sites/travel-live-from.ts')
const load = read('lib/sites/travel-live-load.ts')
const chrome = read('components/sites/travel-chrome.tsx')
const siteChrome = read('components/sites/site-chrome.tsx')
const sitePage = read('components/sites/site-page.tsx')
const skins = read('components/sites/site-skin-css.ts')
const css = read('components/sites/travel-css.ts')
const canvas = read('components/sites/editor/canvas.tsx')
const plan = read('lib/sites/menswork-page.ts')
const state = read('lib/sites/editor/state.ts')
const style = read('lib/theme/site-style.ts')

const slugs = [...kit.matchAll(/\bslug: '([a-z-]+)'/g)].map((m) => m[1])
const want = ['home', 'trips', 'trip', 'about', 'book-a-call', 'field-notes', 'post', 'gallery', 'gift', 'alumni', 'ask', 'not-found']
if (slugs.join() !== want.join()) fail.push(`the kit must list the export's twelve pages in order; found ${slugs.join(', ') || 'none'}`)
if (!/id: 'travel-general'/.test(kit) || !/LOADERS\['travel-general'\] = \(\) => import\('\.\/travel-variants'\)/.test(registry)) fail.push('the kit is not registered as travel-general')
if (!/travelSectionFunction|travelFunctionsFor/.test(kit)) fail.push('the kit does not ask the feature map which sections are on')
if (!/export function travelLiveFrom/.test(from) || !/tierPricedCents/.test(from)) fail.push('room prices are not read from the ticket tiers')
// A price is never typed: no dollar figure is written in the loader, the shaper or the kit.
for (const [name, text] of [['travel-live-from.ts', from], ['travel-live-load.ts', load], ['travel-variants.ts', kit]])
  if (/\$\s?\d/.test(text.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, '').replace(/\$\d(?=[,)\]])/g, ''))) fail.push(`${name} types a price`)
if (!/loadTravelLive = cache\(/.test(load) || !/server-only/.test(load)) fail.push('the live loader is not a cached server read')
if (!/travel: FREQUENCY_PAGE_CSS \+ TRAVEL_SITE_SKIN_CSS/.test(skins)) fail.push('Travel is not a public site skin')
if (!/\.site-doc-section:has\(/.test(css) || !/--tv-section/.test(css)) fail.push('the neighbour rules are not restated through the section wrappers')
if (!/skin\?\.theme === 'travel'/.test(siteChrome) || !/<TravelSiteChrome/.test(siteChrome)) fail.push('the site chrome does not hand a Travel site to its own header and footer')
if (!/data-house-theme="travel"/.test(chrome) || !/data-time=/.test(chrome) || !/TravelFooterView/.test(chrome) || !/TravelHeaderBar/.test(chrome)) fail.push('the Travel chrome does not draw the kit header and footer under Day or Night')
if (!/loadTravelLive\(/.test(sitePage) || !/travelChromeOf\(/.test(sitePage) || !/TRAVEL_FONT_CLASS/.test(sitePage)) fail.push('the site page does not load the live bag, the chrome state and the Funnel faces')
if (!/theme: 'travel'/.test(canvas) || /privateEditorSkinCss\('travel'\)/.test(canvas)) fail.push('the editor canvas does not wear the public Travel skin')
if (!/type\.startsWith\('Travel'\)/.test(plan)) fail.push('Travel blocks are not drawn as their own sections on the site')
if (!existsSync('scripts/render/travel-site.render.tsx') || !existsSync('scripts/render/travel-site-shots.mjs')) fail.push('the fixture render and its screenshot step are missing')
// Released by LIVE-3245, the release row: the pages are served and the theme is public.
if (!/WEBSITE_THEMES_LIVE[^\n]*'Travel'/.test(state) || /travel: \[/.test(style) || /RETIRED_FROM_PICKERS[^\n]*'travel'/.test(style)) fail.push('the Travel pages are built but a published Travel site is not served')
if (fail.length) {
  console.error(fail.map((f) => `✗ ${f}`).join('\n'))
  process.exit(1)
}
console.log('✓ LIVE-3234: twelve Travel pages in the export order, live trips and tier prices, Travel skin and chrome on the site and the canvas, served since the release')
