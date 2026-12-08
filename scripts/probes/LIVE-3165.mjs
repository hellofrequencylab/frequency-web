// LIVE-3165: the private Jack Up the Vibe theme's Spotlight layouts and kit emails. It wears the shared house kit (six layouts, four
// letters) in its own tokens and faces, its Space's Spotlight offers the six looks, and no member Spotlight may store one. Reads the
// sources (no build).
import { existsSync, readFileSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []
const content = read('lib/spotlight/house-kit-content.ts')
if (!/'jack-up-the-vibe': 'jack-up-the-vibe-kit'/.test(content)) bad.push('no jack-up-the-vibe-kit prefix in the house kit')
if (!/'jack-up-the-vibe': \{[\s\S]*?photos\/jack-portrait-round\.webp/.test(content)) bad.push('the house kit has no Jack Up the Vibe words and photos')
const layouts = read('lib/spotlight/layouts.ts')
if (!/'jack-up-the-vibe': LAYOUT_BLURBS/.test(layouts)) bad.push('the six layouts are not registered for jack-up-the-vibe')
if (!/'jack-up-the-vibe': 'jack-up-the-vibe',/.test(layouts)) bad.push('the Jack Up the Vibe Space Spotlight is not keyed to its layouts')
if (!/PRIVATE_LAYOUT_PREFIXES[^\n]*'jack-up-the-vibe-kit:'/.test(layouts)) bad.push('a member Spotlight could store a private layout')
if (!/\[data-kit-theme="jack-up-the-vibe"\][^\n]*--font-juv-heading/.test(read('components/spotlight/house-kit-layouts-css.ts'))) bad.push('the Spotlight sheet has no Jack Up the Vibe presentation')
if (!/JUV_FONT_CLASS/.test(read('components/spotlight/themed-space-spotlight.tsx')) || !/JUV_FONT_CLASS/.test(read('app/spotlight/[handle]/page.tsx'))) bad.push('the Spotlight routes do not load the Jack Up the Vibe faces')
if (!/'jack-up-the-vibe': \{\s*sheet: '[^']*Young\+Serif/.test(read('lib/theme/house-kit-email.ts'))) bad.push('the kit emails have no Jack Up the Vibe look')
if (!/houseKitSamples\('jack-up-the-vibe'\)/.test(read('lib/email-samples/catalog.ts'))) bad.push('the four Jack Up the Vibe letters are not in the sample catalog')
if (/jack-up-the-vibe/.test(read('lib/spotlight/theme.ts'))) bad.push('lib/spotlight/theme.ts lists the private theme as a public preset')
if (bad.length) { console.error(bad.join('\n')); process.exit(1) }
console.log('jack-up-the-vibe: six Spotlight layouts and four kit emails, private to its Space')
