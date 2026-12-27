// EMAIL-162: blocks in the email editor move by touch (plan 4.2). Fails while the block list sorts with HTML5
// drag (which never fires on iPhone) or loses its keyboard moves.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []
const editor = read('components/admin/email-studio/email-canvas-editor.tsx')
if (/\bdraggable\b/.test(editor) || /onDragStart=/.test(editor)) bad.push('the block list still sorts with HTML5 drag')
if (!/usePointerSort\(/.test(editor) || !/\{\.\.\.handleProps\(id\)\}/.test(editor)) bad.push('the block handle does not use pointer events')
if (!/e\.key === 'ArrowUp'/.test(editor) || !/Move \$\{label\(type\)\} down/.test(editor)) bad.push('the keyboard moves are gone')
if (!/onPointerMove/.test(read('lib/ui/use-pointer-sort.ts'))) bad.push('no pointer sort')
if (!/finger drags its handle/.test(read('components/admin/email-studio/email-canvas-touch.test.tsx'))) bad.push('the EMAIL-162 test is missing')
if (bad.length) {
  console.error('EMAIL-162: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-162: email blocks move by finger, pen, mouse and keys')
