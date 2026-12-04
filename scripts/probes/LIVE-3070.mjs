// LIVE-3070: the website editor draws every theme section styled. The canvas renders SiteChrome inside an iframe
// the browser builds, so SiteSkinStyle (LIVE-2694) finds no server-written sheet to reuse and leaves the skin
// empty: header, hero, story, stats and footer showed as bare text (owner screenshot 2026-12-03). The canvas must
// load the skin sheet itself and hand it to SiteChrome, which must draw a handed-in sheet instead of SiteSkinStyle.
import { readFileSync } from 'node:fs'

const bad = []
const canvas = readFileSync('components/sites/editor/canvas.tsx', 'utf8')
const chrome = readFileSync('components/sites/site-chrome.tsx', 'utf8')
if (!/import\(\s*['"]\.\.\/site-skin-css['"]\s*\)/.test(canvas)) bad.push('the editor canvas never loads the skin sheet (site-skin-css), so its frame has none')
if (!/<SiteChrome[^>]*\bskinCss=\{/.test(canvas)) bad.push('the editor canvas does not hand a skin sheet to SiteChrome')
if (!/skinCss !== undefined \? <style/.test(chrome)) bad.push('SiteChrome ignores a handed-in skin sheet and always defers to SiteSkinStyle')
if (/^import \{[^}]*siteSkinCss[^}]*\} from/m.test(canvas)) bad.push('the canvas imports the skin sheet statically; it must stay a lazy chunk')
if (bad.length) { console.error(bad.map((b) => `✗ ${b}`).join('\n')); process.exit(1) }
console.log('✓ LIVE-3070: the editor canvas draws its theme skin sheet')
