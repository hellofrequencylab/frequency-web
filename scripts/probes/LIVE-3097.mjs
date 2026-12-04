// LIVE-3097 (Daniel 2026-12-04 theme audit): the Create a Space / builder preview read its kits from a hand list, and two public
// kits (Honey, Mindless) had no sample hero while the preview is a ghost. The kits now come from the public theme registry
// (SITE_THEMES), and every public kit carries a sample hero unless it is named exempt by design (CyberWitch).
import { readFileSync } from 'node:fs'

const fail = (m) => { console.error(`LIVE-3097 open: ${m}`); process.exit(1) }
const tokens = readFileSync('lib/theme/preview-tokens.ts', 'utf8')
if (!/export const PREVIEW_KIT_ORDER[^=]*=\s*SITE_THEMES\.map/.test(tokens)) fail('PREVIEW_KIT_ORDER is a hand list, not the public theme registry')
const style = readFileSync('lib/theme/site-style.ts', 'utf8')
const defs = style.slice(style.indexOf('export const SITE_THEME_DEFS'), style.indexOf('const RETIRED_FROM_PICKERS'))
const ids = [...new Set([...defs.matchAll(/^\s*id: '([a-z0-9-]+)',/gm)].map((m) => m[1]))]
const retired = (style.match(/RETIRED_FROM_PICKERS[^=]*=\s*new Set\(\[([^\]]*)\]/)?.[1] ?? '').match(/[a-z0-9-]+/g) ?? []
const publicIds = ids.filter((id) => !retired.includes(id))
if (publicIds.length < 10) fail(`could not read the public themes (${publicIds.join(', ')})`)
const site = readFileSync('lib/create-space/preview-site.ts', 'utf8')
const sample = site.slice(site.indexOf('const KIT_SAMPLE'), site.indexOf('export const KIT_SAMPLE_EXEMPT') > 0 ? site.indexOf('export const KIT_SAMPLE_EXEMPT') : site.indexOf('export interface PreviewSite'))
const exempt = (site.match(/KIT_SAMPLE_EXEMPT[^=]*=\s*new Set\(\[([^\]]*)\]/)?.[1] ?? '').match(/[a-z0-9-]+/g) ?? []
const missing = publicIds.filter((id) => !exempt.includes(id) && !new RegExp(`^\\s*'?${id}'?: \\{`, 'm').test(sample))
if (missing.length) fail(`public kits with no preview sample hero: ${missing.join(', ')}`)
if (!/previewCoverageGaps/.test(readFileSync('lib/create-space/preview-site.test.ts', 'utf8'))) fail('no test walks every public kit for preview gaps')
console.log(`LIVE-3097 ok: ${publicIds.length} public kits, each in the builder preview with its sample hero (${exempt.join(', ')} exempt by design).`)
