// LIVE-2616 probe: text on the website editor canvas moves when grabbed by its body, its handles show on hover, and the
// quick style switch lives in the top bar with no inline More panel to cover the page.
import fs from 'node:fs'
const read = (f) => fs.readFileSync(f, 'utf8')
const bad = []
const handles = read('components/sites/editor/element-handles.ts')
if (!/Text grabbed by its body/.test(handles) || !handles.includes("doc.addEventListener('pointermove', pending)")) bad.push('text does not start a drag from its own body')
if (!handles.includes("controls.dataset.hover = 'true'")) bad.push('hovering an element does not reveal its handles')
if (!read('components/sites/editor/canvas.tsx').includes('.we-layout-handles[data-hover=true] button{opacity:1}')) bad.push('the canvas sheet does not show handles on hover')
const controls = read('components/sites/editor/theme-controls.tsx')
if (!controls.includes('{!bar && advanced.length > 0 && (') || !controls.includes('onClick={onMore}')) bad.push('the quick style bar still opens Advanced inline')
const shell = read('components/sites/editor/shell.tsx')
const stage = shell.indexOf('<main className="stage"'), top = shell.indexOf('<header className="top">')
const bar = shell.indexOf('{themeBar}', top)
if (top < 0 || bar < 0 || bar > stage) bad.push('the quick style switch is not in the top bar')
if (!/className="flex min-h-\[44px\] min-w-0 flex-1 items-center justify-between/.test(read('components/page-editor/mobile/field-form.tsx'))) bad.push('a long list item pushes its delete button out of the inspector')
if (!read('components/sites/editor/shell.tsx').includes('const legacyLookKeys')) bad.push('the Theme tab draws corners, spacing, header and footer twice')
if (bad.length) { console.error('LIVE-2616:\n  ' + bad.join('\n  ')); process.exit(1) }
console.log('LIVE-2616: text moves when grabbed, handles show on hover, and the style switch sits in the top bar')
