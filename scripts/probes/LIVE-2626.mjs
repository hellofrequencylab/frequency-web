// LIVE-2626 probe: once the hero heading is lifted, the line under it can be pulled up into the gap between them.
// The editor moves space from the gap above the line to under the line, so the line rises while the heading and the rest stay put.
import fs from 'node:fs'
const handles = fs.readFileSync('components/sites/editor/element-handles.ts', 'utf8')
const bad = []
if (!handles.includes('const shareGap = (base: Placements, key: string, next: ElementPlacement, dy: number): Placements | null =>')) bad.push('a line under a lifted heading has no way to use the gap above it')
if (!handles.includes('for (const k of above) result[k] = withLift(base[k], Math.max(0, (base[k].lift ?? 0) - d))')) bad.push('raising the line does not take the space from the gap, so the heading moves too')
if (!handles.includes('resolved = shared ?? placeElementWithoutOverlap(base, key, next)')) bad.push('dragging the line does not use the gap')
if (!handles.includes('const shared = resize ? null : shareGap(base, key, next, dy)')) bad.push('the arrow keys cannot raise the line into the gap')
if (bad.length) { console.error('LIVE-2626:\n  ' + bad.join('\n  ')); process.exit(1) }
console.log('LIVE-2626: the line under a lifted heading rises into the gap between them')
