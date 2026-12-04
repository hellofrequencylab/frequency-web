// LIVE-3096 (Daniel 2026-12-04 theme audit): Honey (code id `free-human`) is public in the /themes gallery but the Create a
// Space look step left it out with a stale "private Free Human" filter, and the builder preview fallback could show a kit with
// an empty pitch. The look step now offers every public theme, and a preview kit missing from it reads the library tagline.
import { readFileSync } from 'node:fs'

const fail = (m) => { console.error(`LIVE-3096 open: ${m}`); process.exit(1) }
const wizard = readFileSync('lib/spaces/create-wizard.ts', 'utf8')
const decl = wizard.slice(wizard.indexOf('export const WIZARD_THEMES'), wizard.indexOf('export const WIZARD_THEMES') + 200)
if (/id !== 'free-human'/.test(decl)) fail('WIZARD_THEMES still drops Honey (free-human) although the gallery shows it')
const preview = readFileSync('lib/create-space/preview-site.ts', 'utf8')
if (/hint: t\?\.hint \?\? ''/.test(preview)) fail('a builder preview kit missing from WIZARD_THEMES gets an empty hint')
const style = readFileSync('lib/theme/site-style.ts', 'utf8')
const retired = style.match(/RETIRED_FROM_PICKERS[^=]*=\s*new Set\(\[([^\]]*)\]/)?.[1] ?? ''
if (retired.includes("'free-human'")) fail('free-human is private again; re-test the premise')
console.log('LIVE-3096 ok: the Create a Space look step offers Honey, and every preview kit has a pitch.')
