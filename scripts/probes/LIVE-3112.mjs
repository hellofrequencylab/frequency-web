// LIVE-3112: keep the Daniel Tyack theme's foundation token-complete and private while the complete page kit remains unfinished.
import { readFileSync } from 'node:fs'

const read = (path) => readFileSync(path, 'utf8')
const fail = []
const tokens = read('lib/theme/daniel-tyack.ts')
const css = tokens.match(/export const DANIEL_TYACK_TOKENS_CSS = `([\s\S]*?)`\n/)?.[1] ?? ''
const baseCss = tokens.match(/export const DANIEL_TYACK_BASE_CSS = `([\s\S]*?)`\n/)?.[1] ?? ''
const namesSource = tokens.match(/export const DANIEL_TYACK_TOKEN_NAMES = \[([\s\S]*?)\] as const/)?.[1] ?? ''
const names = [...namesSource.matchAll(/"(--dt-[a-z0-9-]+)"/g)].map((match) => match[1])
const declared = [...css.matchAll(/(--dt-[a-z0-9-]+)\s*:/g)].map((match) => match[1])
const manifest = JSON.parse(read('lib/themes/manifests/daniel-tyack.manifest.json'))
const contract = JSON.parse(read('lib/theme/block-contract-map.json'))
const themeContract = JSON.parse(read('lib/sites/editor/theme-contract.json'))
const siteStyle = read('lib/theme/site-style.ts')
const editorState = read('lib/sites/editor/state.ts')
const siteSkins = read('components/sites/site-skin-css.ts')
const skinStyles = read('components/sites/daniel-tyack-css.ts')
const previewSite = read('lib/create-space/preview-site.ts')

if (names.length !== 107 || new Set(names).size !== 107) fail.push(`expected 107 unique archive tokens; found ${names.length}`)
if (names.some((name) => !declared.includes(name))) fail.push('one or more archive token names are missing from the private token sheet')
if (!css.trimStart().startsWith('[data-house-theme="daniel-tyack"]{')) fail.push('token declarations are not scoped to the private theme root')
if (/:root\s*\{/.test(css)) fail.push('token sheet leaks through a global root selector')
if (manifest.id !== 'daniel-tyack' || manifest.offered !== false) fail.push('manifest must identify Daniel Tyack and remain unoffered')
if (Object.keys(contract.themes['daniel-tyack']?.names ?? {}).length !== 45) fail.push('block contract does not map all 45 core tokens')
if (!themeContract.themes?.DanielTyack) fail.push('editor theme contract is missing DanielTyack')
if (!previewSite.includes("'daniel-tyack': {") || !previewSite.includes("'/brand/frequency/photos/daniel-tyack.jpg'")) fail.push('private preview imagery is not assigned to the Daniel Tyack theme')
if (!previewSite.includes("'daniel-tyack': [") || !previewSite.includes("DANIEL_TYACK_INKS.hibiscus")) fail.push('private preview accents are not sourced from the Daniel Tyack palette')
if (!previewSite.includes('export function isPreviewKit(v: unknown)')) fail.push('preview-kit selection guard is missing')
if (!siteStyle.includes("'daniel-tyack': ['danieltyack']")) fail.push('private theme must be assigned only to Daniel Tyack for owner preview')
if (/\['DanielTyack'\s*,?/.test(editorState.match(/WEBSITE_THEMES_LIVE:[^\n]+/)?.[0] ?? '')) fail.push('unfinished theme entered the published theme allowlist')
if (/['"]daniel-tyack['"]\s*:/.test(siteSkins)) fail.push('unfinished Daniel Tyack skin was added to the shared server-renderer registry before LIVE-3111 releases its paths')
if (!read('lib/theme/site-style.ts').includes("'daniel-tyack': { corners: 'square', spacing: 'balanced', header: 'bar', footer: 'full' }")) fail.push('private theme default site look is missing')
if (!skinStyles.includes('DANIEL_TYACK_TOKENS_CSS') || !skinStyles.includes('DANIEL_TYACK_BASE_CSS') || !skinStyles.includes('--dt-role-')) fail.push('private stylesheet foundation is missing tokens, archive utilities, or native-role adapters')
if (!skinStyles.includes('DANIEL_TYACK_TOKEN_NAMES.map((token) => `--${token.slice(5)}:var(${token})`)')) fail.push('archive custom-property names are not bridged from canonical tokens inside the private root')
for (const utility of ['dt-grain', 'dt-halftone', 'dt-rings', 'dt-misprint', 'dt-misprint-2', 'dt-offprint', 'dt-slip-tight', 'dt-slip-loose', 'dt-plate', 'dt-misprint-img', 'dt-overprint', 'dt-overprint-bone', 'dt-regmark', 'dt-inkbar', 'dt-reveal', 'dt-bob', 'dt-drift', 'dt-nudge']) {
  if (!baseCss.includes(`.${utility}`)) fail.push(`archive utility .${utility} is missing`)
}
if (/var\(--(?!dt-)[a-z0-9-]+/.test(baseCss)) fail.push('scoped archive utilities contain unprefixed design tokens')
if (!baseCss.includes('[data-house-theme="daniel-tyack"][data-dt-reveal-ready] .dt-reveal{opacity:0')) fail.push('reveal motion must remain progressively visible until its observer is active')
if (fail.length) {
  console.error(fail.map((item) => `✗ ${item}`).join('\n'))
  process.exit(1)
}
console.log('✓ LIVE-3112: 107 archive tokens, 45 core token mappings, private stylesheet foundation, and unpublished gates; server renderer integration awaits LIVE-3111')
