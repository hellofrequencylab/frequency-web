// LIVE-4241: Own This Theme! comes up where an owner settles a theme (owner 2026-12-16: "should come up at the final
// screen for choosing a theme. Make it an upsell."): the editor's Pick your look sheet, its Theme tab, and Identity and
// branding. Before, the button sat only on the pay-first welcome step.
import { readFileSync } from 'node:fs'

const read = (f) => readFileSync(f, 'utf8')
const firstPick = read('components/sites/editor/theme-first-pick.tsx')
const shell = read('components/sites/editor/shell.tsx')
const page = read('components/sites/editor/editor-page.tsx')
const branding = read('components/spaces/space-branding-form.tsx')
const fails = []
if (!/upsell\?: ReactNode/.test(firstPick) || !/\{upsell\}\s*\n\s*\{error/.test(firstPick)) fails.push('Pick your look draws no upsell above Open my site')
if (!/dynamic\(\(\) => import\('@\/components\/themes\/own-this-theme-button'\)/.test(shell)) fails.push('the editor does not load OwnThisThemeButton lazily')
if (!/const themeUpsell = spaceId \? <OwnThisThemeButton spaceId=\{spaceId\} themeId=\{siteThemeOf\(draft\.theme\)\}/.test(shell)) fails.push('the editor offers no buyout for the draft theme')
if ((shell.match(/\{themeUpsell\}/g) ?? []).length < 2) fails.push('the Theme tab lists do not show the upsell')
if (!/upsell=\{themeUpsell\}/.test(shell)) fails.push('Pick your look is not given the upsell')
if (!/spaceId=\{space\.id\}/.test(page)) fails.push('the editor page does not pass the Space id')
if (!/<OwnThisThemeButton spaceId=\{spaceId\} themeId=\{style\.theme\}/.test(branding)) fails.push('Identity and branding offers no buyout under the Theme cards')
if (fails.length) {
  console.error('LIVE-4241 not done:\n  ' + fails.join('\n  '))
  process.exit(1)
}
console.log('LIVE-4241: Own This Theme! shows on every final theme-choosing screen')
