// LIVE-4291: Alloy's kit, step 2 of 3 (owner 2026-12-16: "duplicate themes with the full kit, available in the theme
// store"). Eleven website pages on the Space's own live data, SitePage routing, the editor framing a published Alloy
// site, Spotlight looks, and eleven emails in the sample catalog. Still held back; release is LIVE-4292.
import { existsSync, readFileSync } from 'node:fs'

const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const fails = []
if (!/alloyPageOf\(/.test(read('components/sites/site-page.tsx'))) fails.push('SitePage does not route Alloy kit pages')
const pages = read('components/sites/alloy-pages.ts')
for (const p of ['home', 'about', 'product', 'checkout', 'contact', 'whats-on', 'join', 'book', 'membership', 'groups', 'library']) if (!pages.includes(`'${p}'`)) fails.push(`no ${p} page`)
if (!/getSpaceReviews|getSpaceFaqs/.test(read('components/sites/alloy-public.tsx'))) fails.push('kit pages are not fed by the Space\'s own data')
if (!/'alloy-kit:'/.test(read('lib/spotlight/layouts.ts')) || !/theme === 'alloy'/.test(read('components/spotlight/themed-space-spotlight.tsx'))) fails.push('no Alloy Spotlight looks')
if (!/ALLOY_EMAIL_TYPES/.test(read('lib/email-samples/catalog.ts'))) fails.push('no Alloy emails in the sample catalog')
if (!/alloyPreview/.test(read('components/sites/editor/canvas.tsx'))) fails.push('the editor does not frame a published Alloy site')
if (!existsSync('public/sites/alloy/textures/wood-dark.webp') || !existsSync('public/sites/alloy/icons/anvil.webp')) fails.push('the kit\'s textures and icons are missing')
if (fails.length) {
  console.error('LIVE-4291 not done:\n  ' + fails.join('\n  '))
  process.exit(1)
}
console.log('LIVE-4291: Alloy has its website pages, Spotlight looks and emails (held back until release)')
