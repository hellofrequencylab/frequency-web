// LIVE-5100: an app carries its /tools drawing everywhere it is featured (owner 2026-12-30: "Use the app graphics
// throughout the site anywhere the app is featured"). AppIcon, the mark beside an app's name in the library, its
// page, Works well with and the build review, draws the shared drawing; library cards get it as a banner and the
// app page hero shows it whole. One table (tools/app-art.ts) decides the drawing for every app and built-in tool.
// Run: node scripts/probes/LIVE-5100.mjs
import fs from 'node:fs'

const bad = []
const icon = fs.readFileSync('components/frequency/site/pages/app-studio/app-icon.tsx', 'utf8')
const library = fs.readFileSync('components/frequency/site/pages/app-studio/apps-library.tsx', 'utf8')
const overview = fs.readFileSync('components/frequency/site/pages/app-studio/app-overview.tsx', 'utf8')
const art = fs.readFileSync('components/frequency/site/pages/app-studio/app-art.css', 'utf8')
if (!/artFor\(id\)/.test(icon) || !/<Illustration id=\{art\} crop \/>/.test(icon)) bad.push('AppIcon does not draw the shared app drawing')
if (!/className="al-banner"[^>]*><Illustration id=\{id\} crop\/>/.test(library)) bad.push('library cards have no drawing banner')
if (!/className="ao-art"[^>]*><Illustration id=\{id\} fill \/>/.test(overview)) bad.push('the app page hero does not show the drawing')
for (const f of [library, overview]) if (!/import '\.\/app-art\.css'/.test(f)) bad.push('a featured-app surface does not load app-art.css')
if (/#[0-9a-fA-F]{3,8}\b/.test(art.replace(/\/\*[\s\S]*?\*\//g, ''))) bad.push('app-art.css hardcodes a colour')
if (bad.length) {
  console.error('LIVE-5100 FAIL\n - ' + bad.join('\n - '))
  process.exit(1)
}
console.log('LIVE-5100 ok: every featured app shows its drawing')
