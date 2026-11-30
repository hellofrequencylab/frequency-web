// LIVE-2617 probe: the website editor's rail opens each tab at its top, the Add tab names blocks without the
// "(all themes)" tag, and a phone or tablet value's source reads as a quiet line that stays silent for the theme.
import fs from 'node:fs'
const read = (f) => fs.readFileSync(f, 'utf8')
const bad = []
const shell = read('components/sites/editor/shell.tsx')
if (!shell.includes('<div className="body" role="tabpanel" aria-label={tab} key={tab}>')) bad.push('a rail tab opens at the scroll position of the last tab')
if (!shell.includes("{c.label.replace(' (all themes)', '')}<small>")) bad.push('Add tab cards carry the (all themes) tag')
const css = read('app/themes/frequency/editor-shell.css')
if (!css.includes('.fld [data-breakpoint-source="theme"]{display:none}')) bad.push('every phone field repeats a Theme default callout')
if (bad.length) { console.error('LIVE-2617:\n  ' + bad.join('\n  ')); process.exit(1) }
console.log('LIVE-2617: tabs open at the top, Add cards read cleanly and breakpoint sources are quiet')
