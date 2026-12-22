// LIVE-2600: every element on every block can be dragged, placed and resized (owner ruling 2026-11-30, "Grid plus pinned
// layer", ADR-1998). Reads the shipped sources and fails until all four phases have landed:
//   1. every block file under components/page-editor/blocks, and the shared site page sections every theme draws
//      (menswork-page.tsx, house-sections.tsx), draws a layout root (data-el-root) and names elements (data-el), so
//      its elements can move on the section grid;
//   2. the Design tab has a Position and size panel for the selected element;
//   3. a pinned layer pins an element to a section corner or edge with a percentage offset (lib/sites/element-pins.ts);
//   4. publish checks warn when a moved link or button is read out of visual order.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const root = process.cwd()
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8')
const dir = 'components/page-editor/blocks'
// A block file registers blocks (ComponentConfig) and draws markup of its own. Helper parts drawn inside another block's root
// (role-forms, role-shop, role-video, offerings-menu) and dynamic.tsx, a config wrapper whose blocks draw in
// components/marketing/blocks.tsx, are not block files: a root of their own would open a second grid inside the block's root.
// Owner ruling 2026-12-22 20:12Z (decision card "Check skips helper files").
const isBlockFile = (file) => { const s = read(file); return s.includes('ComponentConfig') && /<[a-z][a-z0-9]*[\s>]/.test(s) }
const files = [...fs.readdirSync(path.join(root, dir)).filter((f) => f.endsWith('.tsx') && !f.includes('.test.')).map((f) => `${dir}/${f}`).filter(isBlockFile), 'components/sites/menswork-page.tsx', 'components/sites/house-sections.tsx']
const unnamed = files.filter((f) => { const s = read(f); return !s.includes('data-el-root') || !s.includes('data-el=') })
assert.equal(unnamed.length, 0, `${unnamed.length} of ${files.length} block files name no elements, so nothing in them can move: ${unnamed.join(', ')}`)
assert.match(read('components/sites/editor/inspector.tsx'), /Position and size/, 'the Design tab has no Position and size panel for one element')
assert.ok(fs.existsSync(path.join(root, 'lib/sites/element-pins.ts')), 'there is no pinned layer for badges and overlaps')
assert.match(read('lib/sites/editor/publish-checks.ts'), /reading order/i, 'publish checks do not warn when a moved button is read out of visual order')
console.log(`LIVE-2600: every element on every block moves (${files.length} block files)`)
