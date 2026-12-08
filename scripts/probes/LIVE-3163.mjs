// LIVE-3163: the Jack Up the Vibe design system is a private site theme: its own tokens, fonts, chrome and role-block skin, offered only
// to the jack-up-the-vibe Space, previewable in the website editor, and kept out of live publishing until the owner releases it.
import { readFileSync, existsSync } from 'node:fs'

const read = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : '')
const failures = []
const style = read('lib/theme/site-style.ts')
const tokens = read('lib/theme/jack-up-the-vibe.ts')
const skin = read('components/sites/jack-up-the-vibe-css.ts')
const chrome = read('components/sites/site-chrome.tsx')
const page = read('components/sites/site-page.tsx')
const state = read('lib/sites/editor/state.ts')
const mega = read('lib/theme/mega-theme.ts')
const editor = read('components/sites/editor/editor-page.tsx')

if (!/'jack-up-the-vibe': \['jack-up-the-vibe'\]/.test(style)) failures.push('the theme is not limited to the jack-up-the-vibe Space')
if (!/RETIRED_FROM_PICKERS[^\n]*'jack-up-the-vibe'/.test(style)) failures.push('the theme can reach a public picker')
if (!/\{ id: 'jack-up-the-vibe', editor: 'JackUpTheVibe', site: 'jack-up-the-vibe' \}/.test(mega)) failures.push('not registered as a Mega Theme')
if (!/--juv-font-heading/.test(tokens) || !/\[data-th="night"\]/.test(tokens)) failures.push('the token block lacks the design fonts or the Night register')
if (!/@keyframes juv-strike/.test(skin) || !/counter-increment:juv-section/.test(skin) || !/juv-footer-ground/.test(skin)) failures.push('the skin lacks the strike dot, the numbered rail or the earth footer')
if (!/JackUpTheVibeLogo/.test(chrome) || !/JUV_CHROME_COPY\.note/.test(chrome)) failures.push('the site chrome does not draw the emblem lockup or the scope line')
if (!/juvSite \? JUV_FONT_CLASS/.test(page)) failures.push('the public render never loads the theme fonts')
if (!/JUV_FONT_CLASS/.test(editor)) failures.push('the editor preview never loads the theme fonts')
// Released by the owner 2026-12-08 ("Switch jack over to the new theme and space"): the live allowlist is LIVE-3175's to hold now.
void state
if (failures.length) {
  console.error(failures.map((failure) => `✗ ${failure}`).join('\n'))
  process.exit(1)
}
console.log('✓ LIVE-3163: private Jack Up the Vibe theme registered for its Space only, tokens + fonts + chrome + skin, editor preview, released for publishing by LIVE-3175')
