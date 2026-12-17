// LIVE-4438: Alloy's theme page, library entry, manifest, share card, help and setup preview read as the alchemist's study
// (LIVE-4436): no metalwork words, Day and Night pictures and the share card redrawn, and the retired metals' pictures gone.
import { existsSync, readFileSync, readdirSync } from 'node:fs'

const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const fails = []

// The words: no metalworking left on Alloy's pages.
const feature = read('lib/themes/theme-feature-data.ts')
const entry = feature.slice(feature.indexOf("  alloy: {\n    id: 'alloy'"))
if (!entry || /copper|brass|steel|forge|hammer/i.test(entry.slice(0, entry.indexOf('\n  },')))) fails.push('the theme page still talks metalwork')

const library = read('lib/themes/library.ts')
const lib = library.slice(library.indexOf("id: 'alloy',"), library.indexOf("id: 'alloy',") + 600)
if (!/midnight study/.test(lib) || /copper|brass|steel|metalworkers/i.test(lib)) fails.push('the library entry still talks metalwork')
if (/copper|brass|steel/i.test(read('lib/themes/manifests/alloy.manifest.json'))) fails.push('the manifest still names the retired metals')
if (!/card\('alloy', 'Alloy', 'A midnight study[^\n]*athanor\.svg'\)/.test(read('lib/themes/share-cards.ts'))) fails.push('the share card still shows the forge')
if (!/\*\*Alloy\*\*: the alchemist/.test(read('content/help/spaces/themes.md'))) fails.push('the help still describes the forge')
if (!/alloy: \{\s*\n\s*display: "'Cinzel'/.test(read('lib/theme/preview-tokens.ts'))) fails.push('the setup preview still sets Alloy in Oswald')
const shots = 'public/themes-index/s/themes/alloy/shots'
if (existsSync(shots) && readdirSync(shots).some((f) => /^(copper|brass|steel)-/.test(f))) fails.push('retired metal pictures are still in the showcase')

if (fails.length) {
  console.error('LIVE-4438 not done:\n  ' + fails.join('\n  '))
  process.exit(1)
}
console.log("LIVE-4438: Alloy's theme page, library, share card and help read as the alchemist's study, retired pictures gone")
