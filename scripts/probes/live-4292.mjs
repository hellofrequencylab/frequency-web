// LIVE-4292: Alloy's editable starter site and its skin past the kit (owner 2026-12-16: "duplicate themes with the full kit,
// available in the theme store"). Every offered theme carries a website starter kit in its own editor theme (lib/themes/four-parts.test.ts);
// this gives Alloy `alloy-general`, and any page an owner adds beyond the coded forge pages wears the Alloy sheet instead of the
// house fallback. Still held back; the release is LIVE-4293.
import { existsSync, readFileSync } from 'node:fs'

const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const fails = []
const kit = read('lib/sites/kits/alloy-site.ts')
if (!/id: 'alloy-general'/.test(kit) || !/theme: 'Alloy'/.test(kit)) fails.push('no alloy-general starter kit in the Alloy editor theme')
if (!/LOADERS\['alloy-general'\]/.test(read('lib/sites/kits/registry.ts'))) fails.push('the starter kit is not registered')
if (!/Alloy: ALLOY_KIT_INDEX/.test(read('components/sites/editor/kit-library.tsx'))) fails.push('the editor Theme tab does not list the kit')
if (!/skin\.theme === 'alloy'\) return HOUSE_CSS \+ FREQUENCY_PAGE_CSS \+ ALLOY_CSS/.test(read('components/sites/site-chrome.tsx'))) fails.push('a page past the kit wears no Alloy sheet')
if (!/theme: 'alloy' as const/.test(read('components/sites/site-page.tsx'))) fails.push('the site does not dress an Alloy page')
if (!/alloy: 'alloy-'/.test(read('lib/themes/four-parts.test.ts'))) fails.push('the four-parts guard does not name Alloy\'s emails')
if (fails.length) {
  console.error('LIVE-4292 not done:\n  ' + fails.join('\n  '))
  process.exit(1)
}
console.log('LIVE-4292: Alloy has its editable starter site and its skin on every page (held back until release)')
