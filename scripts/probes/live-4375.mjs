// LIVE-4375: Boutique wears pictures of its own, never Shear Karma's photographs (owner 2026-12-17: "Change the images for
// Boutique, those belong to Shear Karma"). Before, public/sites/boutique/photos held byte-for-byte copies of Shear's three
// photographs, and the kit, Spotlight, emails, builder preview, /themes shots and share card all showed them.
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'

const fails = []
const md5 = (f) => createHash('md5').update(readFileSync(f)).digest('hex')
const shear = new Set(readdirSync('public/sites/shear/photos').map((f) => md5(`public/sites/shear/photos/${f}`)))
for (const f of readdirSync('public/sites/boutique/photos')) if (shear.has(md5(`public/sites/boutique/photos/${f}`))) fails.push(`public/sites/boutique/photos/${f} is a Shear Karma photograph`)
for (const f of ['linen-arch-light', 'sage-sprig', 'leaf-blades']) if (!existsSync(`public/sites/boutique/photos/${f}.webp`)) fails.push(`missing public/sites/boutique/photos/${f}.webp`)
const users = ['lib/sites/kits/boutique-site.ts', 'components/spotlight/boutique-kit-layouts.tsx', 'components/sites/boutique-chrome.tsx', 'lib/email-samples/catalog.ts', 'lib/create-space/preview-site.ts', 'lib/themes/share-cards.ts', 'components/frequency/site/pages/themes/kit-showcase/data.ts']
for (const f of users) {
  const src = readFileSync(f, 'utf8')
  if (/sites\/boutique\/photos\/(hero-knit-portrait|golden-hour-profile)|PHOTO\('(hero-knit-portrait|golden-hour-profile)'\)/.test(src)) fails.push(`${f} still names a Shear photograph`)
}
if (!/'boutique\/share'/.test(readFileSync('lib/themes/library-assets.ts', 'utf8')) || !existsSync('public/themes/boutique/share.webp')) fails.push('the /themes/boutique share slot has no picture')
if (fails.length) {
  console.error('LIVE-4375 not done:\n  ' + fails.join('\n  '))
  process.exit(1)
}
console.log("LIVE-4375: Boutique wears its own pictures, none of Shear Karma's, and every theme page slot is filled")
