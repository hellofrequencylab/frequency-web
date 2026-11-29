// PROG-E6K: the /pages/canvas layer tree takes the website Layers keyboard model and a move across columns.
// This probe RUNS the shipped rules (the repo's own code, nothing replaced but `server-only`): the canvas tree's
// across rule, the shared Layers key rules it is wired to, and the Space page write guard on the page the move
// makes (what the canvas's one draft write stores).
//
// It fails unless:
//   1. a block moves to the END of the neighbouring column of its own row, never into another row, and an empty
//      column takes it;
//   2. there is nowhere to go from a one column row, from the edge, or into a column already holding 12 blocks;
//   3. the slot is one the canvas tree and the stored page both take: the block lands there with its words, and a
//      live data section at its cap (Events) is still the only one after the write guard;
//   4. the shared key rules answer for a canvas list: one tab stop (the selected block, else the first), arrows,
//      Home and End walk every row, Alt and Left or Right is always a column move, Delete names who takes focus;
// and that the layer list is wired to those rules (a roving tabindex, the keys, the 44px Move left and Move right
// on the selected row), the canvas hands it a removal by block through the one draft write, and the route is
// still dark behind EDITOR_CANVAS.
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
assert.equal(typeof canvas.acrossSlot, 'function', 'the canvas tree has no move across columns')
const { acrossSlot, canvasTree, moveInTree, MAX_COLUMN_BLOCKS } = canvas
const { placeNode, sanitizeNodeLayout, MAX_STACK } = await load('lib/entity-blocks/node-ops.ts')
const { flattenLayers, layerTabStop, nextLayerFocus, planLayerKey } = await load('lib/sites/editor/layer-focus.ts')

const A = 'ntext000001', B = 'ncallout001', EVENTS = 'nevents0001', ALONE = 'nalone00001'
const page = () => ({
  rows: [
    { id: 'r0', columns: 1, cells: [[{ nid: ALONE, type: 'editorial' }]] },
    { id: 'r1', columns: 2, cells: [[{ nid: A, type: 'text', content: { text: 'Left words' } }, { nid: B, type: 'callout' }], [{ nid: EVENTS, type: 'events' }]] },
    { id: 'r2', columns: 2, cells: [[], [{ nid: 'ntext000002', type: 'text' }]] },
  ],
  bench: [],
})
const treeOf = (layout) => canvasTree(layout, [])
const ids = (tree) => tree.map((row) => row.columns.map((stack) => stack.map((layer) => layer.id)))

// 1. The end of the neighbouring column of its own row.
const tree = treeOf(page())
assert.deepEqual(acrossSlot(tree, A, 1), { rowId: 'r1', col: 1, index: 1 }, 'a block must go to the end of the column to its right')
assert.deepEqual(acrossSlot(tree, EVENTS, -1), { rowId: 'r1', col: 0, index: 2 }, 'and to the end of the column to its left')
assert.deepEqual(acrossSlot(tree, 'ntext000002', -1), { rowId: 'r2', col: 0, index: 0 }, 'an empty column takes a block')
for (const row of tree) for (const layer of row.columns.flat()) for (const direction of [-1, 1]) {
  const to = acrossSlot(tree, layer.id, direction)
  assert.ok(!to || to.rowId === row.id, 'a move across columns must never leave the block\'s own row')
}

// 2. Nowhere to go.
assert.equal(acrossSlot(tree, ALONE, 1), null, 'a one column row has no other column')
assert.equal(acrossSlot(tree, ALONE, -1), null)
assert.equal(acrossSlot(tree, A, -1), null, 'the left column has nothing to its left')
assert.equal(acrossSlot(tree, EVENTS, 1), null)
assert.equal(acrossSlot(tree, 'nnotthere01', 1), null, 'a block that is not on the page goes nowhere')
assert.equal(MAX_COLUMN_BLOCKS, MAX_STACK, 'the canvas must refuse at the page store\'s own column cap')
const full = page()
full.rows[1].cells[1] = Array.from({ length: MAX_STACK }, (_, i) => ({ nid: `nfull${String(i).padStart(6, '0')}`, type: 'text' }))
assert.equal(acrossSlot(treeOf(full), A, 1), null, 'a full column must refuse: one more block would be dropped when the page is stored')

// 3. The slot is taken by the tree the tab shows and by the page the draft write stores.
const to = acrossSlot(tree, A, 1)
assert.deepEqual(ids(moveInTree(tree, A, to))[1], [[B], [EVENTS, A]], 'the tab must show the block at the end of the other column')
const stored = sanitizeNodeLayout(placeNode(page(), A, to.rowId, to.col, to.index), 'space')
assert.deepEqual(ids(treeOf(stored))[1], [[B], [EVENTS, A]], 'the stored page must hold it there')
assert.deepEqual(stored.rows[1].cells[1][1].content, { text: 'Left words' }, 'its words travel with it')
const carried = acrossSlot(tree, EVENTS, -1)
const kept = sanitizeNodeLayout(placeNode(page(), EVENTS, carried.rowId, carried.col, carried.index), 'space')
assert.deepEqual(kept.rows[1].cells.map((stack) => stack.map((node) => node.type)), [['text', 'callout', 'events'], []], 'the write guard keeps the moved live section, once')

// 4. The shared key rules, on the canvas list as the layer list reads it (every block, in reading order).
const rows = flattenLayers(tree.flatMap((row) => row.columns.flat()).map((layer) => ({ id: layer.id, slots: [] })))
assert.deepEqual(rows.map((row) => row.id), [ALONE, A, B, EVENTS, 'ntext000002'])
assert.equal(layerTabStop(rows, null), ALONE, 'with nothing selected the first row takes Tab')
assert.equal(layerTabStop(rows, EVENTS), EVENTS, 'else the selected block does')
assert.equal(nextLayerFocus(rows, B, 'ArrowDown'), EVENTS, 'Down walks across columns')
assert.equal(nextLayerFocus(rows, A, 'ArrowUp'), ALONE, 'Up walks across rows')
assert.equal(nextLayerFocus(rows, B, 'End'), 'ntext000002')
const key = (k, mods = {}) => ({ key: k, altKey: false, metaKey: false, ctrlKey: false, shiftKey: false, ...mods })
assert.deepEqual(planLayerKey(rows, ALONE, 0, key('ArrowLeft', { altKey: true })), { kind: 'column', direction: -1 }, 'Alt and Left is a column move even with nowhere to go, so Back never fires')
assert.deepEqual(planLayerKey(rows, A, 0, key('ArrowRight', { altKey: true })), { kind: 'column', direction: 1 })
assert.deepEqual(planLayerKey(rows, B, 0, key('Delete')), { kind: 'act', shortcut: 'delete', refocus: EVENTS }, 'Delete passes focus to the next row')
assert.deepEqual(planLayerKey(rows, 'ntext000002', 0, key('Backspace')), { kind: 'act', shortcut: 'delete', refocus: EVENTS }, 'and from the last row to the one before')

// The wiring.
const read = (file) => fs.readFileSync(file, 'utf8')
const list = read('components/builder/canvas/layer-list.tsx')
assert.ok(/from '@\/lib\/sites\/editor\/layer-focus'/.test(list) && /planLayerKey\(rows, id, 0, e\)/.test(list) && /layerTabStop\(rows, selectedId \?\? null\)/.test(list), 'the layer list must take its keys and its tab stop from the shared Layers rules')
assert.ok(/const tab = layer\.id === stop \? 0 : -1/.test(list) && /data-layer-name="" tabIndex=\{tab\}/.test(list), 'the list must be one tab stop (a roving tabindex)')
assert.ok(/plan\?\.kind === 'column'\) \{ e\.preventDefault\(\); sendAcross\(id, plan\.direction\)/.test(list), 'Alt and Left or Right must always be taken and send the block across')
assert.ok(/acrossSlot\(nested, id, direction\)/.test(list) && /onMove\(id, to\)\n\s+setSay\(`\$\{nameOf\(id\)\} moved to column/.test(list), 'a move across must go through onMove and be said')
assert.ok(/min-h-11 min-w-11" data-across="left"/.test(list) && /min-h-11 min-w-11" data-across="right"/.test(list), 'the selected row must carry 44px Move left and Move right')
assert.ok(/plan\.shortcut === 'delete' && onRemove/.test(list) && /if \(plan\.refocus\) focusRow\(plan\.refocus\)/.test(list), 'Delete must remove and pass focus on')
assert.ok(/e\.key === 'Enter' \|\| e\.key === ' '/.test(list), 'Enter or Space must pick the row')
assert.ok(!/hover:/.test(list), 'the layer list must not depend on hover')
const hook = read('components/builder/canvas/use-canvas-document.ts')
assert.ok(/const removeBlock = useCallback\(\(nid: string\) => \{\n\s+if \(hasBlock\(shown\.current\.tree, nid\)\) send\(\{ nid, change: \{ kind: 'remove', keep: true \} \}\)/.test(hook), 'a removal by block must go through the one draft write, kept so Undo can put it back')
const shell = read('components/builder/canvas/collab-canvas.tsx')
assert.ok(/<LayerList [^\n]*onMove=\{document \? real\.move : undefined\}[^\n]*onRemove=\{document\?\.canSave \? real\.removeBlock : undefined\}/.test(shell), 'the canvas must hand the layer list the saved move and, when the page can change, the removal')
assert.ok(/envFlag\('EDITOR_CANVAS'\)\) notFound\(\)/.test(read('app/(main)/pages/canvas/page.tsx')), 'the canvas route must stay dark behind EDITOR_CANVAS')
console.log('PROG-E6K: the /pages/canvas layer tree has the shared Layers keys, one tab stop, and a move across columns through the one draft write')
