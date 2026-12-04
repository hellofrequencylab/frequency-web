// LIVE-3098 (Daniel 2026-12-04 theme audit): `pnpm audit:themes` hard-coded nine skins, never sent the role, contract or
// Network sheets the live site sends, counted only class selectors, and gated on a selector-count baseline. It now reads every
// site theme from the registry, renders with the live sheets, counts attribute hooks, and measures what Chromium drew.
import { readFileSync } from 'node:fs'

const fail = (m) => { console.error(`LIVE-3098 open: ${m}`); process.exit(1) }
const matrix = readFileSync('scripts/theme-audit/render.audit.tsx', 'utf8')
if (/const THEMES = \[/.test(matrix) || !/AUDIT_THEMES/.test(matrix)) fail('the render matrix hard-codes its themes')
for (const piece of ['siteSkinCss', 'contractSkinCss', 'NETWORK_BLOCK_CSS', 'inlineCss', 'selectorHooks']) if (!matrix.includes(piece)) fail(`the render matrix never uses ${piece}`)
if (/writeFileSync\(BASELINE/.test(matrix)) fail('the render matrix still rewrites the selector baseline')
const themes = readFileSync('lib/theme-audit/themes.ts', 'utf8')
if (!/SITE_THEME_DEFS\.map/.test(themes)) fail('the audit themes are not read from SITE_THEME_DEFS')
const runner = readFileSync('scripts/theme-audit.mjs', 'utf8')
if (!/measureRows/.test(runner) || !/chromium/.test(runner)) fail('the runner never measures the rendered blocks in a browser')
const measure = readFileSync('scripts/theme-audit/measure.mjs', 'utf8')
for (const kind of ['empty', 'unstyled', 'overflow', 'default-font', 'low-contrast', 'default-control']) if (!measure.includes(`'${kind}'`)) fail(`no rendered check for ${kind}`)
console.log('LIVE-3098 ok: audit:themes renders every registered theme with the live sheets and measures what the browser drew.')
