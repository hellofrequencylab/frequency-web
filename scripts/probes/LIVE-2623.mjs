// LIVE-2623 probe: moving one element in a tall section (a full-screen hero with its copy at the bottom) keeps the rest where it
// was drawn. The opened grid packs its rows to the side the content sat on instead of stretching them over the whole height, and a
// heading's measured span never rounds narrower than the line it fills.
import fs from 'node:fs'
const read = (f) => fs.readFileSync(f, 'utf8')
const bad = []
const lib = read('lib/sites/element-layout.ts')
if (!lib.includes("align-content:${cleanElementAlign(align) ?? 'start'}")) bad.push('the public grid stretches its rows over a tall root, so the copy jumps up and spreads out')
if (!lib.includes('layout.tablet?.elementAlign ?? base')) bad.push('tablet and phone do not inherit where the rows sit')
const handles = read('components/sites/editor/element-handles.ts')
if (!handles.includes('layoutRoot.style.alignContent = align')) bad.push('the drag preview stretches the rows, so everything jumps the moment a drag starts')
if (!handles.includes('const align: ElementAlign = storedAlign ?? measureAlign()')) bad.push('the editor does not read where the content sat before the first move')
if (!read('components/sites/editor/canvas.tsx').includes('elementAlign: align')) bad.push('the drop does not store where the rows sit')
if (!read('lib/sites/editor/state.ts').includes('elementAlign: cleanElementAlign(x.elementAlign)')) bad.push('a saved draft drops where the rows sit')
if (!read('lib/sites/editor/layout.ts').includes('Math.ceil((item.width + gap) / step - 0.02)')) bad.push('a heading that fills its line rounds to a narrower span and wraps')
if (bad.length) { console.error('LIVE-2623:\n  ' + bad.join('\n  ')); process.exit(1) }
console.log('LIVE-2623: moving one element keeps a tall section where it was drawn')
