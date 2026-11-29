// PROG-E6I: while a block is HELD by a long press, the list SCROLLS when the finger nears the top or bottom
// edge of what scrolls it, in the Space page builder rail and in the website Layers (one shared hook).
// This probe RUNS the shipped rule (lib/builder/gesture.ts, nothing replaced) the way the hook runs it, one
// frame at a time over a list with a scroll range, and reads how far the list went.
//
// It fails unless:
//   1. a finger in the middle of the box scrolls nothing, however long it is held;
//   2. a finger resting near the bottom edge carries a list 3000px long to its end, and near the top edge
//      carries it back to the start, in a few seconds and never past either end;
//   3. the nearer the edge, the faster; on the edge and past it the speed is the cap, never more;
//   4. a frame never scrolls less than 1px while the speed is not 0, and a long gap never makes a jump;
//   5. a box too short for two edge zones still has a middle that holds still;
// and that the shared long press hook scrolls from that rule only once the press has armed, looks up the
// landing place again after each scroll, stops on a lift and on Escape, and that both builders use that hook.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import ts from 'typescript'

const root = process.cwd()
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8')
// gesture.ts is pure and imports nothing, so it is transpiled and loaded as it ships.
const js = ts.transpileModule(read('lib/builder/gesture.ts'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText
const out = path.join(fs.mkdtempSync(path.join(fs.realpathSync(process.env.TMPDIR || '/tmp'), 'prog-e6i-')), 'gesture.mjs')
fs.writeFileSync(out, js)
const gesture = await import(pathToFileURL(out).href)
fs.rmSync(path.dirname(out), { recursive: true, force: true })

assert.equal(typeof gesture.edgeScrollSpeed, 'function', 'there is no auto scroll rule: a held block cannot reach a place off the screen')
assert.equal(typeof gesture.edgeScrollStep, 'function', 'there is no per frame scroll step')
const { edgeScrollSpeed, edgeScrollStep, EDGE_SCROLL_ZONE, EDGE_SCROLL_MAX } = gesture

// The hook's loop, on a list with `range` px of travel shown in a box from `top` to `bottom`: a finger held
// still at `y` for `ms`, at 60 frames a second. Returns where the list ends up and the frames that scrolled.
function holdAt(y, { top = 0, bottom = 800, range = 3000, from = 0, ms = 6000 } = {}) {
  let at = from, moved = 0
  for (let t = 0; t < ms; t += 16) {
    const step = edgeScrollStep(edgeScrollSpeed(y, top, bottom), 16)
    if (!step) break
    const next = Math.max(0, Math.min(range, at + step))
    if (next === at) break
    at = next
    moved += 1
  }
  return { at, moved }
}

// 1. The middle holds still.
assert.deepEqual(holdAt(400), { at: 0, moved: 0 }, 'a block held in the middle of the screen must not scroll the list')
assert.equal(holdAt(EDGE_SCROLL_ZONE).at, 0, 'the inner edge of the zone is still')
assert.equal(holdAt(800 - EDGE_SCROLL_ZONE).at, 0)

// 2. Near an edge, the far end of a long list is reached, and never passed.
assert.equal(holdAt(795).at, 3000, 'a block held near the bottom edge must reach the end of a long list')
assert.equal(holdAt(5, { from: 3000 }).at, 0, 'a block held near the top edge must reach the start')
assert.ok(holdAt(795, { ms: 2000 }).at > 1200, 'the scroll must be fast enough to cross a long page in a few seconds')
assert.equal(holdAt(795, { range: 40 }).at, 40, 'the scroll stops at the end of the list')
assert.equal(holdAt(5).moved, 0, 'a list at its start has nowhere to go up')
// A panel that scrolls (not the page): the zone is measured from the panel's own edges.
assert.ok(holdAt(495, { top: 100, bottom: 500, ms: 500 }).at > 0, 'a panel scrolls near its own bottom edge')
assert.equal(holdAt(300, { top: 100, bottom: 500 }).at, 0)

// 3. Nearer is faster; the cap holds on the edge and past it.
const slow = edgeScrollSpeed(800 - EDGE_SCROLL_ZONE + 4, 0, 800), fast = edgeScrollSpeed(796, 0, 800)
assert.ok(slow > 0 && fast > slow * 2, 'the speed must climb toward the edge')
assert.equal(edgeScrollSpeed(4, 0, 800), -fast, 'the top edge mirrors the bottom')
assert.equal(edgeScrollSpeed(800, 0, 800), EDGE_SCROLL_MAX)
assert.equal(edgeScrollSpeed(5000, 0, 800), EDGE_SCROLL_MAX, 'a finger past the edge scrolls at the cap, never faster')
assert.equal(edgeScrollSpeed(-5000, 0, 800), -EDGE_SCROLL_MAX)

// 4. One frame: at least 1px, never a jump.
assert.equal(Math.abs(edgeScrollStep(slow, 4)), 1, 'a slow speed on a fast screen still moves')
assert.equal(edgeScrollStep(EDGE_SCROLL_MAX, 60000), edgeScrollStep(EDGE_SCROLL_MAX, 50), 'a tab that slept must not make the list jump')
assert.equal(edgeScrollStep(0, 16), 0)

// 5. A short box keeps a still middle.
assert.equal(edgeScrollSpeed(145, 100, 190), 0, 'a short panel must not scroll from its middle')
assert.ok(edgeScrollSpeed(102, 100, 190) < 0 && edgeScrollSpeed(188, 100, 190) > 0)
assert.equal(edgeScrollSpeed(10, 100, 100), 0, 'a box with no height never scrolls')

// The hook: one place, armed only, the landing place looked up again, stopped on every way out.
const hook = read('lib/builder/use-layer-touch-drag.ts')
assert.ok(/edgeScrollStep\(edgeScrollSpeed\(/.test(hook), 'the shared hook must scroll from the shared rule')
assert.ok(/press\.current\.phase !== 'armed'\) return\n\s+const box = scrollBoxOf\(host\)/.test(hook), 'the list must scroll only once the long press has armed')
assert.ok(/host\.scrollTop = before \+ step[\s\S]*?lookUnder\(host\.ownerDocument, state\.x, state\.y\)[\s\S]*?requestAnimationFrame\(glideFrame\)/.test(hook), 'after each scroll the place under the still finger must be looked up again')
assert.ok(/const clear = \(\) => \{[^\n]*stopGlide\(\) \}/.test(hook) && /const reset = \(\) => \{\n\s+clear\(\)/.test(hook), 'a lift, a cancel and Escape must stop the scroll')
assert.ok(/overflowY/.test(hook) && /scrollingElement/.test(hook), 'the hook must find the panel that scrolls, else the page')
assert.ok(/from '@\/lib\/builder\/use-layer-touch-drag'/.test(read('components/entity-blocks/space-canvas/space-canvas-editor.tsx')), 'the Space page builder rail must use the shared hook')
assert.ok(/from '@\/lib\/builder\/use-layer-touch-drag'/.test(read('components/sites/editor/shell.tsx')), 'the website Layers must use the shared hook')
console.log('PROG-E6I: a held block scrolls the list near its top or bottom edge, in the Space page builder and the website Layers')
