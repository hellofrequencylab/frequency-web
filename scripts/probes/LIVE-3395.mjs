// LIVE-3395: the Meld site draws with the export's own font files under its own family names, so the platform's
// same-named variable Bricolage can never win the match and set the headlines narrower than the export.
import { readFileSync, existsSync } from 'node:fs'
const bad = []
for (const f of ['BricolageGrotesque-600', 'BricolageGrotesque-800', 'HankenGrotesk-400', 'HankenGrotesk-400italic', 'HankenGrotesk-600', 'HankenGrotesk-700']) {
  if (!existsSync(`public/sites/meld/fonts/${f}.woff2`)) bad.push(`missing ${f}.woff2`)
}
const src = readFileSync('components/sites/meld-public.tsx', 'utf8')
if (!src.includes('--ml-font-display:"Meld Display"') || !src.includes('${MELD_FACES}')) bad.push('page does not use the export faces')
if (bad.length) { console.error(`LIVE-3395: ${bad.join('; ')}`); process.exit(1) }
console.log('LIVE-3395: Meld draws with the export font files')
