// LIVE-3117 probe: a button, card or picture on the website editor canvas moves when grabbed, instead of the browser
// dragging its link or image out of the page.
import fs from 'node:fs'
const read = (f) => fs.readFileSync(f, 'utf8')
const bad = []
const handles = read('components/sites/editor/element-handles.ts')
if (!/node\.addEventListener\('dragstart', nativeDrag\)/.test(handles)) bad.push('a named element lets the browser start its own link or picture drag')
const canvas = read('components/sites/editor/canvas.tsx')
if (!canvas.includes('.we-section a,.we-section img{-webkit-user-drag:none}')) bad.push('links and pictures on the canvas are still draggable by the browser')
if (!/onDragStartCapture=\{\(e\) => \{ if \(!preview && !\(e\.target as HTMLElement\)\.closest\?\.\('\.we-section-label/.test(canvas)) bad.push('the canvas does not stop native drags outside the section reorder handle')
if (!read('components/sites/editor/element-handles.test.ts').includes('keeps the browser from dragging a link or picture')) bad.push('no test covers the native drag guard')
if (bad.length) { console.error('LIVE-3117:\n  ' + bad.join('\n  ')); process.exit(1) }
console.log('LIVE-3117: buttons, cards and pictures move with the element drag, not the browser link drag')
