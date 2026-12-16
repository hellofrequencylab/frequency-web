// LIVE-4201: a theme a Space bought outright leaves the library (owner 2026-12-16: "Once it's claimed, it cannot be used or
// purchased"). Consequence measured, from the tree:
//   1. THE READERS. lib/theme/exclusives.ts exports claimedThemeIds (every sold theme, for public lists), isThemeClaimed and
//      themesClaimedElsewhere (sold to another Space, for one Space's pickers).
//   2. THE PICKERS. themesForSpace takes the claimed-elsewhere list and drops those themes; the website editor, the Identity and
//      branding form and the Create a Space look step all receive it from the server.
//   3. THE PUBLIC PAGES. /themes drops a claimed kit's section and counts (asserted by a render test), the five sellable
//      themes' pages 404 when claimed, and the sitemap leaves their URLs out.
import { existsSync, readFileSync } from 'node:fs'

const fail = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : (fail.push(`missing ${p}`), ''))
const need = (file, re, why) => { if (!re.test(read(file))) fail.push(`${file}: ${why}`) }

need('lib/theme/exclusives.ts', /export async function claimedThemeIds\(/, 'no claimedThemeIds reader')
need('lib/theme/exclusives.ts', /export async function themesClaimedElsewhere\(/, 'no themesClaimedElsewhere reader')
need('lib/theme/exclusives.ts', /export async function isThemeClaimed\(/, 'no isThemeClaimed reader')
need('lib/theme/site-style.ts', /export function themesForSpace\([^)]*claimedElsewhere[^)]*\)[\s\S]{0,400}!claimedElsewhere\.includes\(t\.id\)/, 'themesForSpace does not drop themes claimed elsewhere')

need('components/sites/editor/editor-page.tsx', /themesClaimedElsewhere\(space\.id\)[\s\S]*claimedThemes=\{claimedElsewhere\}/, 'the website editor page does not pass claimed themes')
need('components/sites/editor/shell.tsx', /themesForSpace\(spaceSlug, claimedThemes\)/, 'the editor picker ignores claimed themes')
need('app/(main)/spaces/[slug]/manage/rail-getters.ts', /themesClaimedElsewhere\(space\.id\)[\s\S]*buildBrandingData\([^)]*claimed\)/, 'branding data carries no claimed themes')
need('components/spaces/space-branding-form.tsx', /themesForSpace\(slug, claimedThemes\)/, 'the branding picker ignores claimed themes')
need('components/spaces/create-flow/look-step.tsx', /WIZARD_THEMES\.filter\(\(t\) => !claimed\.includes\(t\.id\)\)/, 'the look step offers claimed themes')
need('app/(main)/spaces/new/page.tsx', /claimedThemeIds\(\)[\s\S]*claimedThemes=\{claimedThemes\}/, 'the Create a Space page passes no claimed themes')

need('components/frequency/site/pages/themes/frequency-themes.tsx', /themeShowcaseLinks\(await claimedThemeIds\(\)\)/, '/themes does not read claimed themes')
need('components/frequency/site/pages/themes/kit-showcase/use-kit-showcase.ts', /const OFFERED = [\s\S]{0,120}props\.links\.claimed[\s\S]*const N = OFFERED\.length/, 'the showcase still counts claimed kits')
need('test/themes-gallery.render.test.tsx', /drops a claimed theme from the page/, 'no render test for a claimed kit')
for (const [file, id] of [['app/(marketing)/themes/[theme]/page.tsx', 'id'], ['app/(marketing)/themes/cyberwitch/page.tsx', "'cyberwitch'"], ['app/(marketing)/themes/network/page.tsx', "'network-kit'"], ['app/(marketing)/themes/temple/page.tsx', "'temple-kit'"]]) {
  need(file, new RegExp(`if \\(await isThemeClaimed\\(${id.replace(/[-]/g, '\\-')}\\)\\) notFound\\(\\)`), 'a claimed theme keeps its page')
}
need('app/sitemap.ts', /claimedThemeIds\(\)[\s\S]{0,200}themePagePath\(id\)[\s\S]{0,200}staticRoutes\.filter/, 'the sitemap still lists claimed theme pages')

if (fail.length) {
  console.error(`LIVE-4201: ${fail.length} problem(s):\n  ${fail.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-4201: claimed themes leave the gallery, their pages, the sitemap and every picker')
