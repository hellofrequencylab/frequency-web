// LIVE-2620 probe: a named placement wins over the opened grid's unplaced default for an element inside a group, so a heading
// dragged out of a copy column lands where it was dropped instead of drawing full width on its own row.
import fs from 'node:fs'
const src = fs.readFileSync('lib/sites/element-layout.ts', 'utf8')
const bad = []
if (src.includes('${root} [data-el-group]>*{')) bad.push('the unplaced default for a group child outranks [data-el="name"], so grouped elements ignore their placement')
if (!src.includes('${root} :where([data-el-group])>*{grid-column:1/-1;grid-row:auto}')) bad.push('the unplaced default for a group child is missing or weighted differently')
if (bad.length) { console.error('LIVE-2620:\n  ' + bad.join('\n  ')); process.exit(1) }
console.log('LIVE-2620: placed elements inside a group keep their column and row on the public sheet')
