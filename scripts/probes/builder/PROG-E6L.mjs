// PROG-E6L: a block on the /pages/canvas layer tree is DRAGGED to any column, by a long press on touch and by a
// mouse. This probe RUNS the shipped rules (the repo's own code, nothing replaced but `server-only`): the canvas
// tree's drop rule on a tree read from a Space page document, the move it reports applied to the tree the tab
// shows and to the stored page through the Space write guard (what the canvas's one draft write stores).
//
// It fails unless:
//   1. a drop on the other column of a row, on an empty column, or on a block of another row answers a slot, and
//      that slot puts the block just before the block it was dropped on, in the tab's tree and in the stored page,
//      with its words;
//   2. a drop on the place the block already has, on a row or a column that is not there, moves nothing;
//   3. a column already holding 12 blocks refuses and is reported full; a reorder inside it is still a move;
//   4. a live data section at its cap (Events) is dragged to another row and is still the only one after the
//      write guard;
//   5. the rule is the Space page builder's own (one function, in a module with no block registry);
// and that the layer tree takes the long press through the shared hook (so the list scrolls near its edge while a
// block is held), carries the shared landing data on every block and every column, gives a mouse the browser's
// drag, ends both in one drop that goes through onMove and is said, and that the route is still dark.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { registerHooks } from 'node:module'
import { pathToFileURL, fileURLToPath } from 'node:url'
import ts from 'typescript'

const root = process.cwd()
const exists = (file) => fs.existsSync(file) && fs.statSync(file).isFile()
const sourceFile = (base) => [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')].find(exists)
registerHooks({
  resolve(spec, context, next) {
    if (spec === 'server-only') return { url: 'data:text/javascript,', shortCircuit: true }
    const from = context.parentURL?.startsWith('file:') ? path.dirname(fileURLToPath(context.parentURL)) : root
    const base = spec.startsWith('@/') ? path.join(root, spec.slice(2)) : spec.startsWith('.') ? path.resolve(from, spec) : null
    const file = base && !base.includes(`${path.sep}node_modules${path.sep}`) ? sourceFile(base) : null
    return file ? { url: pathToFileURL(file).href, shortCircuit: true } : next(spec, context)
  },
  load(url, context, next) {
    if (url.startsWith('file:') && url.endsWith('.json') && !url.includes('/node_modules/')) return { format: 'json', source: fs.readFileSync(fileURLToPath(url), 'utf8'), shortCircuit: true }
    if (!url.startsWith('file:') || !/\.tsx?$/.test(url) || url.includes('/node_modules/')) return next(url, context)
    const file = fileURLToPath(url)
    const source = ts.transpileModule(fs.readFileSync(file, 'utf8'), { fileName: file, compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText
    return { format: 'module', source, shortCircuit: true }
  },
})
const load = (file) => import(pathToFileURL(path.join(root, file)).href)

const canvas = await load('lib/builder/canvas-tree.ts')
assert.equal(typeof canvas.dropSlot, 'function', 'the canvas tree has no drop rule: a block cannot be dragged into another column')
const { dropSlot, columnFull, canvasTree, moveInTree, MAX_COLUMN_BLOCKS } = canvas
const ops = await load('lib/entity-blocks/node-ops.ts')
const { placeNode, sanitizeNodeLayout } = ops

const A = 'ntext000001', B = 'ncallout001', EVENTS = 'nevents0001', ALONE = 'nalone00001'
const page = () => ({
  rows: [
    { id: 'r0', columns: 1, cells: [[{ nid: ALONE, type: 'editorial' }]] },
    { id: 'r1', columns: 2, cells: [[{ nid: A, type: 'text', content: { text: 'Left words' } }, { nid: B, type: 'callout' }], [{ nid: EVENTS, type: 'events' }]] },
    { id: 'r2', columns: 2, cells: [[], []] },
  ],
  bench: [],
})
const treeOf = (layout) => canvasTree(layout, [])
const ids = (tree) => tree.map((row) => row.columns.map((stack) => stack.map((layer) => layer.id)))
const at = (rowId, col, index) => ({ rowId, col, index })
/** Drag `id` onto a place: what the tab shows, and what the draft write stores. Both must agree. */
function dragTo(layout, id, place) {
  const tree = treeOf(layout)
  const slot = dropSlot(tree, id, place)
  assert.ok(slot, `a drop of ${id} on ${JSON.stringify(place)} must be a move`)
  const shown = ids(moveInTree(tree, id, slot))
  const stored = sanitizeNodeLayout(placeNode(layout, id, slot.rowId, slot.col, slot.index), 'space')
  assert.deepEqual(ids(treeOf(stored)), shown, 'the stored page must hold the block where the tab shows it')
  return { shown, stored }
}

// 1. Another column, an empty column, another row: just before the block dropped on.
assert.deepEqual(dragTo(page(), A, at('r1', 1, 0)).shown[1], [[B], [A, EVENTS]], 'a block dropped on a block of the other column must land just before it')
const across = dragTo(page(), A, at('r1', 1, 1))
assert.deepEqual(across.shown[1], [[B], [EVENTS, A]], 'a block dropped on the other column must land at its end')
assert.deepEqual(across.stored.rows[1].cells[1][1].content, { text: 'Left words' }, 'its words travel with it')
assert.deepEqual(dragTo(page(), B, at('r2', 1, 0)).shown, [[[ALONE]], [[A], [EVENTS]], [[], [B]]], 'an empty column of another row takes a dragged block')
assert.deepEqual(dragTo(page(), B, at('r0', 0, 0)).shown[0], [[B, ALONE]], 'a block dropped on a block of another row lands just before it')
// Inside its own column the slot counts the block lifted out: dropped on the column's end, it is last.
assert.deepEqual(dragTo(page(), A, at('r1', 0, 2)).shown[1], [[B, A], [EVENTS]])

// 2. Nothing to do, or no such place.
const tree = treeOf(page())
assert.equal(dropSlot(tree, A, at('r1', 0, 0)), null, 'a drop on its own place moves nothing')
assert.equal(dropSlot(tree, A, at('r1', 0, 1)), null, 'a drop just below itself moves nothing')
assert.equal(dropSlot(tree, A, at('r9', 0, 0)), null, 'a row that is not there refuses')
assert.equal(dropSlot(tree, A, at('r0', 1, 0)), null, 'a column that is not there refuses')
assert.equal(dropSlot(tree, 'nnotthere01', at('r2', 0, 0)), null)

// 3. The 12 block cap.
const full = page()
full.rows[2].cells[1] = Array.from({ length: MAX_COLUMN_BLOCKS }, (_, i) => ({ nid: `nfull${String(i).padStart(6, '0')}`, type: 'text' }))
const fullTree = treeOf(full)
assert.equal(MAX_COLUMN_BLOCKS, 12)
assert.equal(dropSlot(fullTree, A, at('r2', 1, 0)), null, 'a full column must refuse the drop: one more block would be dropped when the page is stored')
assert.equal(columnFull(fullTree, A, at('r2', 1, 0)), true, 'and the drag must be told the column is full')
assert.equal(columnFull(fullTree, A, at('r2', 0, 0)), false)
assert.deepEqual(dropSlot(fullTree, 'nfull000011', at('r2', 1, 0)), at('r2', 1, 0), 'a reorder inside the full column adds nothing and is still a move')

// 4. A live data section at its cap, dragged to another row.
const carried = dragTo(page(), EVENTS, at('r0', 0, 1)).stored
assert.deepEqual(carried.rows.map((row) => row.cells.map((stack) => stack.map((node) => node.type))), [[['editorial', 'events']], [['text', 'callout'], []], [[], []]], 'the write guard keeps the dragged live section, once, where it landed')

// 5. One rule.
const rule = await load('lib/entity-blocks/column-drop.ts')
assert.equal(rule.dropMoveTarget, ops.dropMoveTarget, 'the canvas and the Space page builder must share one drop rule')
const read = (file) => fs.readFileSync(file, 'utf8')
assert.ok(!/from '\.\/registry'|block-content|from 'react'/.test(read('lib/entity-blocks/column-drop.ts')), 'the drop rule module must carry no block registry, so the canvas chunk can take it')
assert.ok(/dropMoveTarget\(tree\.map\(/.test(read('lib/builder/canvas-tree.ts')) && !/node-ops'/.test(read('lib/builder/canvas-tree.ts').replace(/^\s*(\/\/|\*|\/\*).*$/gm, '')), 'the canvas tree must read the shared rule, not the registry-carrying module')

// The wiring.
const list = read('components/builder/canvas/layer-list.tsx')
assert.ok(/from '@\/lib\/builder\/use-layer-touch-drag'/.test(list) && /useLayerTouchDrag\(\{[\s\S]*?onDrop: dropBlock/.test(list), 'the layer tree must take the long press through the shared hook')
assert.ok(/edgeScrollStep\(edgeScrollSpeed\(/.test(read('lib/builder/use-layer-touch-drag.ts')), 'that hook must still scroll the list while a block is held near its edge')
assert.ok(/data-layer-id=\{held \? layer\.id : undefined\}/.test(list), 'a block must be held by its name')
assert.ok(/\.\.\.landing\(endKey, \{ parentId: row\.id, slotKey, index: stack\.length \}\)/.test(list) && /\.\.\.landing\(id, \{ parentId: row\.id, slotKey, index \}\)/.test(list) && /\.\.\.layerDropAttrs\(key, target\)/.test(list), 'every column and every block must be a landing place, in the shared landing data')
assert.ok(/draggable: true/.test(list) && /dropBlock\(id, target, key\)/.test(list) && /isTouchPress\(lastPointer\.current\)\) \{ event\.preventDefault\(\); return \}/.test(list), 'a mouse must drag the row and end in the same drop, and a finger must never start that drag')
assert.ok(/const lands = dropSlot\(nested, id, place\)/.test(list) && /onMove\(id, lands\)\n\s+setSay\(/.test(list), 'a drop must be decided by the drop rule, go through onMove, and be said')
assert.ok(/data-landing="end"/.test(list) && /data-landing="full"/.test(list), 'a drag must show where the block will land, or that the column is full')
assert.ok(/<LayerList [^\n]*onMove=\{document \? real\.move : undefined\}/.test(read('components/builder/canvas/collab-canvas.tsx')), 'the canvas must hand the layer tree the saved move (the one draft write)')
assert.ok(/envFlag\('EDITOR_CANVAS'\)\) notFound\(\)/.test(read('app/(main)/pages/canvas/page.tsx')), 'the canvas route must stay dark behind EDITOR_CANVAS')
console.log('PROG-E6L: a block on the /pages/canvas layer tree is dragged to any column, by a long press and by a mouse, through the one draft write')
