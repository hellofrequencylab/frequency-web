// LIVE-4280: the Boutique theme exists as Shear's public twin (owner 2026-12-16: "duplicate themes with the full kit, available in
// the theme store"): its own id, root and --btq-* tokens, a live website render (skin, header, footer, faces), the editor wiring, and a
// ten-page kit with neutral sample content. Before, Shear was the only theme with this look and it is private to one Space.
import { existsSync, readFileSync } from 'node:fs'

const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const fails = []
const style = read('lib/theme/site-style.ts')
if (!/\| 'shear' \| 'boutique'/.test(style) || !/id: 'boutique',/.test(style)) fails.push('site-style does not register the boutique theme')
const tokens = read('lib/theme/boutique.ts')
if (!/\[data-house-theme="boutique"\]/.test(tokens) || !/--btq-bg:/.test(tokens)) fails.push('lib/theme/boutique.ts holds no --btq-* token sheet on its own root')
const css = read('components/sites/boutique-css.ts')
if (!css || /--shk-|\/sites\/shear\//.test(css) || !/\.btq-wordmark/.test(css)) fails.push('the Boutique skin is missing, reaches into Shear, or draws no wordmark')
if (!/boutiqueSite \? BOUTIQUE_CSS/.test(read('components/sites/site-page.tsx'))) fails.push('a published Boutique site does not wear its skin')
const chrome = read('components/sites/site-chrome.tsx')
if (!/btq \? <BoutiqueLogo/.test(chrome) || !/btq \? 'btq-footer-ground'/.test(chrome)) fails.push('the site chrome draws no Boutique lockup or forest footer')
if (!/WEBSITE_THEMES_LIVE[^\n]*'Boutique'[^\n]*'FreeHuman'\]\)/.test(read('lib/sites/editor/state.ts'))) fails.push('Boutique is not a live website render')
if (!/LOADERS\['boutique-site'\]/.test(read('lib/sites/kits/registry.ts'))) fails.push('the boutique-site kit is not registered')
const kit = read('lib/sites/kits/boutique-site.ts')
if (!kit || /shear|karma|carlsbad|glossgenius|wixstatic|sharla|pio pico|innersense/i.test(kit.replace(/^\/\/.*$/gm, ''))) fails.push('the Boutique kit is missing or carries a real studio’s content')
if (!existsSync('public/sites/boutique/photos/leaf-blades.webp')) fails.push('the Boutique photographs are not in public/sites/boutique')
if (fails.length) {
  console.error('LIVE-4280 not done:\n  ' + fails.join('\n  '))
  process.exit(1)
}
console.log('LIVE-4280: Boutique is a theme of its own with a live website render and a neutral ten-page kit')
