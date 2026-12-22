// LIVE-4620 (child of LIVE-2600, phase 2): the website editor's Design tab has a Position and size panel for the one element
// picked on the canvas or in Layers, and it writes through the same no-overlap placement a drop uses.
import assert from 'node:assert/strict'
import fs from 'node:fs'

const read = (file) => fs.readFileSync(file, 'utf8')
const inspector = read('components/sites/editor/inspector.tsx')
const lib = read('lib/sites/editor/element-position.ts')
const shell = read('components/sites/editor/shell.tsx')
assert.match(inspector, /<summary>Position and size<\/summary><ElementPositionFields/, 'the Design tab draws no Position and size panel')
assert.match(inspector, /field: 'column'[\s\S]*field: 'span'[\s\S]*field: 'row'[\s\S]*field: 'rowSpan'[\s\S]*field: 'height'/, 'the panel lacks column, width, row, rows tall or height')
assert.match(lib, /placeElementWithoutOverlap\(/, 'a panel change does not move siblings out of the way as a drop does')
assert.match(shell, /element=\{activeEl \?/, 'the editor does not tell the inspector which element is picked')
console.log('LIVE-4620: Position and size panel edits the picked element')
