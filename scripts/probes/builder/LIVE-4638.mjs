// LIVE-4638 (found 2026-12-22 on the signed-in editor, after LIVE-2600 closed): the private theme sites the website editor shows
// as a preview panel (Daniel Tyack, Copper Armory, Alloy) draw their own pages outside the block registry, so the editor cannot
// pick or move any element on them. Passes once each of these site renderers draws layout roots and named elements.
import assert from 'node:assert/strict'
import fs from 'node:fs'

const files = ['components/sites/daniel-tyack-site.tsx', 'components/sites/copper-armory-site.tsx', 'components/sites/alloy-site.tsx']
const unnamed = files.filter((f) => { const s = fs.readFileSync(f, 'utf8'); return !s.includes('data-el-root') || !s.includes('data-el=') })
assert.equal(unnamed.length, 0, `${unnamed.length} of ${files.length} private theme sites name no elements, so nothing on them can be picked or moved in the editor: ${unnamed.join(', ')}`)
console.log('LIVE-4638: private theme sites name their elements')
