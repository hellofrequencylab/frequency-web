// LIVE-3118 probe: Vera never reports a change that left the page as it was, says what she changed in words, and
// points an ask to move one element (a button, a heading) to the canvas drag instead of a section change.
import fs from 'node:fs'
const read = (f) => fs.readFileSync(f, 'utf8')
const bad = []
const layout = read('lib/sites/editor/vera-layout.ts')
if (layout.includes("(change.kind === 'move' && index === change.toPosition - 1)")) bad.push('a move to the position a section already holds still counts as applied')
if (!layout.includes('it is already that way, so nothing changed')) bad.push('a line that changed nothing is not reported as such')
if (!read('lib/ai/website-layout.ts').includes('You cannot move, nudge or resize one element inside a section')) bad.push('Vera is not told to send an element move to the canvas drag')
const shell = read('components/sites/editor/shell.tsx')
if (shell.includes('Applied ${applied} to your draft') || !shell.includes('Done: ${done.join')) bad.push('the editor confirms a bare count instead of what changed')
if (bad.length) { console.error('LIVE-3118:\n  ' + bad.join('\n  ')); process.exit(1) }
console.log('LIVE-3118: Vera only confirms real changes, in words, and sends element moves to the canvas')
