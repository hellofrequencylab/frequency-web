// The Free Human Theme Kit is registered as a Mega Theme, wears the editor's FreeHuman family, publishes live and ships its
// thirteen starter kits. The 2026-10-29 "private like House of Fates" ruling was lifted 2026-11-18 (offered as Honey, LIVE-2358),
// and the Create a Space look step follows the gallery since LIVE-3096 (Daniel 2026-12-04: drop the stale private filter).
import { existsSync, readFileSync } from 'node:fs'

let bad = 0
const fail = (m) => {
  console.error(`free-human registered: ${m}`)
  bad++
}
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')

if (!/id: 'free-human', editor: 'FreeHuman', site: 'free-human'/.test(read('lib/theme/mega-theme.ts'))) fail('MEGA_THEMES has no free-human entry')
if (!/'FreeHuman'\]\)/.test(read('lib/sites/editor/state.ts').split('WEBSITE_THEMES_LIVE')[1] ?? '')) fail('FreeHuman is not in WEBSITE_THEMES_LIVE')
// Daniel 2026-11-18: "Make sure Free Human Movement is in the theme library" (offered as Honey, LIVE-2358).
if (/RETIRED_FROM_PICKERS[^\n]*'free-human'/.test(read('lib/theme/site-style.ts'))) fail('free-human is held out of the site theme picker')
if (/id !== 'free-human'/.test(read('lib/spaces/create-wizard.ts'))) fail('the wizard look step still hides free-human (Honey) by hand')
if (!/'free-human': FREE_HUMAN_SURFACE/.test(read('lib/theme/mega-surfaces.ts'))) fail('free-human has no email and Spotlight surface')
if (!/id: 'free-human'/.test(read('lib/spotlight/theme.ts'))) fail('free-human has no Spotlight preset')
if (!/free-human-\$\{niche\}/.test(read('lib/sites/kits/registry.ts'))) fail('the kit registry has no free-human-<niche> loaders')
const config = read('lib/page-editor/config.tsx')
for (const f of ['freeHumanBlocks', 'freeHumanCalendarBlocks', 'freeHumanWheelBlocks']) if (!config.includes(f)) fail(`the page editor does not register ${f}`)
process.exit(bad ? 1 : 0)
