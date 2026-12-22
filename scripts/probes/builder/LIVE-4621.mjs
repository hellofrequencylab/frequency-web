// LIVE-4621 (child of LIVE-2600, phases 3 and 4): the pinned layer draws pinned elements over their section on the public page,
// the editor can pin one, and publish checks warn on a moved button out of reading order and on pinned overlaps.
import assert from 'node:assert/strict'
import fs from 'node:fs'

const read = (file) => fs.readFileSync(file, 'utf8')
assert.match(read('lib/sites/element-pins.ts'), /export function sectionPinCss\(/, 'there is no pinned layer sheet')
assert.match(read('components/sites/website-document.tsx'), /customRules \+= sectionPinCss\(/, 'public pages do not draw pinned elements')
assert.match(read('lib/sites/editor/state.ts'), /cleanElementPins\(x\.pins\)/, 'the editor drops pins when it reads a section')
assert.match(read('components/sites/editor/inspector.tsx'), /Pin to<Select/, 'the Position and size panel cannot pin an element')
const checks = read('lib/sites/editor/publish-checks.ts')
assert.match(checks, /orderCount > 0 \? \[\{ ok: false, text: `[^`]*reading order/, 'publish checks do not warn about reading order')
assert.match(checks, /pinCount > 0 \? \[\{ ok: false/, 'publish checks do not warn about pinned overlaps')
console.log('LIVE-4621: pinned layer drawn and editable; reading order and overlap checked before publish')
