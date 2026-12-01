// LIVE-2625 probe: the top heading of a hero that draws its copy at the bottom can be pulled up into the open space above it.
// The public sheet keeps a stored lift as space under the element, and the editor turns an upward pull on the top row into a lift.
import fs from 'node:fs'
const read = (f) => fs.readFileSync(f, 'utf8')
const bad = []
const lib = read('lib/sites/element-layout.ts')
if (!lib.includes("${p.lift ? `;margin-bottom:${p.lift}px` : ''}")) bad.push('the public sheet ignores a lift, so a heading pulled up drops back on the live page')
if (!lib.includes('placement.lift = clamp(p.lift, 1, 1600, 1)')) bad.push('a saved lift is thrown away when the draft is cleaned')
const handles = read('components/sites/editor/element-handles.ts')
if (!handles.includes('if (initial.row === top && dy < 0) return keep(')) bad.push('pulling the top heading up does nothing: no row sits above it')
if (!handles.includes("node.style.marginBottom = p.lift ? `${p.lift}px` : ''")) bad.push('the drag preview does not show the heading rising')
if (!handles.includes('if (!resize) next = lifted(initial, next, base, dy, measureRoom())')) bad.push('the arrow keys cannot lift the heading')
if (bad.length) { console.error('LIVE-2625:\n  ' + bad.join('\n  ')); process.exit(1) }
console.log('LIVE-2625: the top heading of a bottom-drawn hero moves up into the open space')
