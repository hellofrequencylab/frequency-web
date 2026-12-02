// LIVE-2678 probe (Layers per element, LIVE-2600 phase 2): the website editor's Layers rail, canvas and inspector point at the
// same named element (data-el) both ways. Fails on main: Layers lists sections only, a click on a canvas element names no
// element, and nothing scrolls the rail. Passes once:
//   - the selected section's elements are rows under its Layers row, each picking its element (rail → canvas + inspector);
//   - a canvas click names the element it landed in, and the rail lights and scrolls to that row (canvas → rail + inspector);
//   - a rail pick lights the element on the canvas and scrolls it into view;
//   - the tests that hold both halves exist.
import fs from 'node:fs'
const read = (file) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '')
const sync = read('lib/sites/editor/element-sync.ts')
const canvas = read('components/sites/editor/canvas.tsx')
const shell = read('components/sites/editor/shell.tsx')
const bad = []
for (const fn of ['sectionElements', 'elementAt', 'findElement', 'elementFocus', 'sectionIdFor']) if (!sync.includes(`export function ${fn}(`)) bad.push(`lib/sites/editor/element-sync.ts has no ${fn}`)
if (!canvas.includes('onElementSelect?.(id, elementAt(e.target, e.currentTarget))')) bad.push('a click on a canvas element does not name the element it landed in')
if (!canvas.includes("report(selectedId, section ? sectionElements(")) bad.push('the selected section does not report the elements it draws to the rail')
if (!canvas.includes("node.setAttribute('data-site-el-selected', 'true')") || !canvas.includes('if (revealed.current === revealEl) return')) bad.push('a rail pick neither lights the element on the canvas nor scrolls it into view')
if (!canvas.includes('sectionIdFor(latest.current.doc.content, selectedId)')) bad.push('a block picked inside a column does not scroll its section into view')
if (!shell.includes('data-layer-el={el.name}') || !shell.includes('onClick={() => pickLayerElement(node.id, el.name)}')) bad.push('Layers does not list the selected section\'s elements as rows that pick them')
if (!shell.includes("activeEl ? elementFocus(activeEl) : null")) bad.push('the inspector does not scroll to the field of the picked element')
if (!shell.includes("const row = rows.find((el) => activeEl ? el.dataset.layerEl === activeEl : el.dataset.layerId === selectedId)")) bad.push('a canvas pick does not scroll the Layers rail to its row')
for (const test of ['lib/sites/editor/element-sync.test.ts', 'components/sites/editor/canvas.elements.test.tsx', 'components/sites/editor/shell.elements.test.tsx']) if (!read(test).includes('LIVE-2678')) bad.push(`${test} does not hold LIVE-2678`)
if (bad.length) { console.error('LIVE-2678:\n  ' + bad.join('\n  ')); process.exit(1) }
console.log('LIVE-2678: Layers lists each selected section\'s elements, and a pick on the rail or the canvas brings the other (and the inspector field) into view')
