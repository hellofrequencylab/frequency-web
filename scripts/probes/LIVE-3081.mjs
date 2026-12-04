// LIVE-3081 (2026-12-03 beta signup audit): /launch-your-business and the other builders showed the theme chip
// "free-human" (the code id) instead of its name, Honey. PREVIEW_KITS took labels from WIZARD_THEMES, which leaves
// Free Human out on purpose, and fell back to the id.
import { readFileSync } from 'node:fs'

const src = readFileSync('lib/create-space/preview-site.ts', 'utf8')
if (!/label: t\?\.label \?\? SITE_THEME_DEFS\.find\(\(d\) => d\.id === id\)\?\.label \?\? id/.test(src)) {
  console.error('LIVE-3081 open: a builder kit missing from WIZARD_THEMES shows its raw id as its label (free-human, not Honey)')
  process.exit(1)
}
console.log('LIVE-3081 ok: every builder theme chip shows its name; Free Human reads Honey.')
