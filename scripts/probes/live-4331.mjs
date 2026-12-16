// LIVE-4331: Craftsman, the public twin of the private Aiden Tyack theme, is a registered theme with every part a theme has: its id,
// tokens and skin on its own root (the private sheet moved, never edited), the faces, the editor's tokens and dials, the accent
// families, emails, Spotlight layouts and preset, and its manifest. It stays held back from the pickers until its kit ships (LIVE-4332).
import { existsSync, readFileSync } from 'node:fs'

const read = (f) => readFileSync(f, 'utf8')
const fails = []
const style = read('lib/theme/site-style.ts')
if (!/\| 'craftsman'/.test(style) || !/id: 'craftsman',\s*\n\s*label: 'Craftsman'/.test(style)) fails.push('craftsman is not a site theme')
if (!existsSync('lib/theme/craftsman.ts') || !/replaceAll\(PRIVATE_ROOT, ROOT\)/.test(read('lib/theme/craftsman.ts'))) fails.push('no Craftsman token module drawn from the private sheet')
if (!existsSync('components/sites/craftsman-css.ts') || !/toCraftsmanScope\(AIDEN_TYACK_CSS\)/.test(read('components/sites/craftsman-css.ts'))) fails.push('no Craftsman skin')
if (!/'\/sites\/craftsman\/mark\.svg'/.test(read('lib/theme/craftsman.ts'))) fails.push('Craftsman wears the private lockup')
if (!/craftsmanSite \? CRAFTSMAN_CSS/.test(read('components/sites/site-page.tsx'))) fails.push('the site render does not dress a Craftsman site')
if (!/skin\.theme === 'craftsman'\) return HOUSE_CSS \+ FREQUENCY_PAGE_CSS \+ CRAFTSMAN_CSS/.test(read('components/sites/site-chrome.tsx'))) fails.push('the chrome has no Craftsman sheet')
if (!/\{ id: 'craftsman', editor: 'Craftsman', site: 'craftsman' \}/.test(read('lib/theme/mega-theme.ts'))) fails.push('no Craftsman mega theme')
if (!/"Craftsman":/.test(read('lib/sites/editor/theme-contract.json'))) fails.push('the editor has no Craftsman tokens')
if (!existsSync('lib/themes/manifests/craftsman.manifest.json')) fails.push('no Craftsman manifest')
if (!/craftsman: 'craftsman-kit'/.test(read('lib/spotlight/house-kit-content.ts'))) fails.push('no Craftsman Spotlight layouts')
if (!/id: 'craftsman', label: 'Craftsman'/.test(read('lib/spotlight/theme.ts'))) fails.push('no Craftsman Spotlight preset')
if (!/houseKitSamples\('craftsman'\)/.test(read('lib/email-samples/catalog.ts'))) fails.push('no Craftsman emails')
// The private original keeps its own root, logo and photos.
if (/craftsman/i.test(read('lib/theme/aiden-tyack.ts')) || /craftsman/i.test(read('components/sites/aiden-tyack-css.ts'))) fails.push('the private Aiden Tyack sheet was edited for Craftsman')
if (fails.length) {
  console.error('LIVE-4331 not done:\n  ' + fails.join('\n  '))
  process.exit(1)
}
console.log('LIVE-4331: Craftsman is registered with every part of a theme')
