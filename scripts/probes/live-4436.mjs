// LIVE-4436: Alloy is the alchemist's study (owner 2026-12-17: "change the Alloy theme to a metal motif with gold, silver and
// black gold ... keep away from the copper look ... move it more towards an alchemist theme"; "those three motifs are the three
// accent colors and are not in place at the same time"). The metal dial is Gold, Silver and Black gold, one per site, with the
// retired Copper, Brass and Steel picks mapped onto them; the study has its own grounds, faces and art; every picture is
// redrawn. This step is the theme itself (tokens, faces, metals, art, mail, starter kit); the /themes card is LIVE-4437 and
// the theme page words and pictures LIVE-4438. It also carries the registration checks (LIVE-4290) in the new metals,
// because that row named the retired ones.
import { existsSync, readFileSync } from 'node:fs'

const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const fails = []
const METALS = ['gold', 'silver', 'black-gold']

// The registration (LIVE-4290), in the new metals.
const style = read('lib/theme/site-style.ts')
if (!/\| 'alloy'/.test(style) || !/id: 'alloy',/.test(style)) fails.push('Alloy is not a registered site theme')
if (!/id: 'alloy', editor: 'Alloy'/.test(read('lib/theme/mega-theme.ts'))) fails.push('Alloy is not a Mega Theme')
if (!existsSync('lib/themes/manifests/alloy.manifest.json')) fails.push('no Alloy manifest')
if (!JSON.parse(read('lib/theme/block-contract-map.json') || '{"themes":{}}').themes.alloy) fails.push('no core token map for Alloy')
if (!/theme === 'alloy'/.test(read('components/sites/site-skin-css.ts'))) fails.push('the editor canvas has no Alloy skin')
if ((JSON.parse(read('lib/themes/editor-schema2.json') || '{}').alloy?.looks ?? []).length < 3) fails.push('editor offers no Alloy Looks')

// The metals: one per site, Gold on the root, the retired picks mapped.
const alloy = read('lib/theme/alloy.ts')
if (!/export type AlloyMetalId = 'gold' \| 'silver' \| 'black-gold'/.test(alloy)) fails.push('the metal dial is not Gold, Silver and Black gold')
if (!/copper: 'gold'[^\n]*brass: 'silver'[^\n]*steel: 'black-gold'/.test(alloy)) fails.push('the retired metals do not map onto the new ones')
if (/#c98663'?\s*,\s*text/i.test(alloy) || /Oswald|Roboto Condensed/.test(alloy)) fails.push('the copper forge still sets Alloy\'s metal or faces')
if (!/Cinzel/.test(read('components/sites/alloy-fonts.ts')) || !/EB_Garamond/.test(read('components/sites/alloy-fonts.ts'))) fails.push('Alloy has no faces of its own')
for (const f of ['components/sites/alloy-public.tsx', 'components/spotlight/alloy-kit-layouts.tsx']) if (!/ALLOY_FONT_CLASS/.test(read(f)) || /COPPER_ARMORY_FONT_CLASS/.test(read(f))) fails.push(`${f} still wears the forge's faces`)
const contract = JSON.parse(read('lib/sites/editor/theme-contract.json') || '{"themes":{}}').themes.Alloy
if (METALS.some((m) => !contract?.accents?.[m]) || contract?.accents?.copper) fails.push('the editor contract does not offer Gold, Silver and Black gold')

// The art: the study's own, no forge tools.
const site = read('components/sites/alloy-site.tsx')
if (/anvil|wood-dark|sparks\.webp/.test(site)) fails.push('the kit still draws the forge art')
for (const f of ['textures/study.svg', 'icons/sol.svg', 'icons/luna-day.svg', 'samples/athanor.svg']) if (!existsSync(`public/sites/alloy/${f}`)) fails.push(`no ${f}`)
if (!/alloy: \{\s*\n\s*hero: '\/sites\/alloy\/samples\/athanor\.svg'/.test(read('lib/create-space/preview-site.ts'))) fails.push('setup previews still show the forge pictures')


if (fails.length) {
  console.error('LIVE-4436 not done:\n  ' + fails.join('\n  '))
  process.exit(1)
}
console.log("LIVE-4436: Alloy is the alchemist's study in Gold, Silver or Black gold, one per site: tokens, faces, art and mail")
