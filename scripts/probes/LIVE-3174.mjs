// LIVE-3174: the website editor shows the Conscious Copper Armory Space its real kit pages, not the block document in
// the copper skin (the "hybrid" of generic blocks, New World chrome and Bold sections the owner saw on 2026-12-08).
import { readFileSync, existsSync } from 'node:fs'

const read = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : '')
const fail = []
const preview = read('components/sites/editor/copper-armory-site-preview.tsx')
const canvas = read('components/sites/editor/canvas.tsx')
const shell = read('components/sites/editor/shell.tsx')

if (!/export function CopperArmorySitePreview\(/.test(preview)) fail.push('the editor has no Copper Armory preview')
if (!/COPPER_ARMORY_PAGES/.test(preview) || !/siteHref\(siteBase/.test(preview)) fail.push('the preview does not open the kit page a visitor gets')
if (!/copperArmoryPreview && theme === 'CopperArmory' \? <CopperArmorySitePreview/.test(canvas)) fail.push('the canvas still draws the block document for the Copper Armory Space')
const wired = (shell.match(/copperArmoryPreview=\{spaceSlug === 'consciouscopperarmory'\}/g) ?? []).length
if (wired < 3) fail.push(`the editor shell passes the preview switch to ${wired} of 3 canvases`)

if (fail.length) { console.error('✗ LIVE-3174:\n  ' + fail.join('\n  ')); process.exit(1) }
console.log('✓ LIVE-3174: the editor canvas shows the Conscious Copper Armory kit pages on every canvas')
