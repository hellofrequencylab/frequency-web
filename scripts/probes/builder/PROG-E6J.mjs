// PROG-E6J: a block tile in the Space page builder rail is dragged BETWEEN sections. This probe RUNS the
// shipped drop operation on a Space page document (the repo's own code end to end, nothing replaced but
// `server-only`) and pushes the result through the Space write guard (what the builder's one draft save
// stores).
//
// It fails unless:
//   1. a drop on a column or a tile of another section lands the block there, at the place dropped on, with
//      its words, and takes it out of the section it left, down the page and up it;
//   2. a column of another section at the 12 block cap refuses the drop instead of dropping a block;
//   3. a drop that changes nothing, or names a section or a column that does not exist, moves nothing;
//   4. the per-type limit and the live data section cap hold after the write guard: the one Events section
//      carried to another section is still the only one, and a page handed two keeps one after a drag;
//   5. the type-keyed store answers through the same rule;
// and that the rail says which section the block went to, marks a full column of another section, and both
// canvas stores still drop through the one rule and the one draft write.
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

const { moveNodeTo, dropMoveTarget, sanitizeNodeLayout } = await import(pathToFileURL(path.join(root, 'lib/entity-blocks/node-ops.ts')).href)

const A = 'ntext000001', B = 'ncallout001', EVENTS = 'nevents0001', ALONE = 'nalone00001'
const page = () => ({
  rows: [
    { id: 'r0', columns: 1, cells: [[{ nid: ALONE, type: 'editorial' }]] },
    { id: 'r1', columns: 2, cells: [[{ nid: A, type: 'text', content: { text: 'Left words' } }, { nid: B, type: 'callout' }], [{ nid: EVENTS, type: 'events' }]] },
    { id: 'r2', columns: 2, cells: [[], []] },
  ],
  bench: [],
})
const ids = (layout) => layout.rows.map((row) => row.cells.map((stack) => stack.map((node) => node.nid)))
const at = (rowId, col, index) => ({ rowId, col, index })

// 1. Another section is a landing place, down the page and up it.
const down = moveNodeTo(page(), A, at('r2', 1, 0))
assert.deepEqual(ids(down), [[[ALONE]], [[B], [EVENTS]], [[], [A]]], 'a block dropped on a column of another section must land there and leave its own')
assert.deepEqual(down.rows[2].cells[1][0].content, { text: 'Left words' }, 'its words travel with it')
assert.deepEqual(ids(moveNodeTo(page(), B, at('r0', 0, 0))), [[[B, ALONE]], [[A], [EVENTS]], [[], []]], 'a drop on a tile of another section lands just before it')
assert.deepEqual(ids(moveNodeTo(page(), B, at('r0', 0, 1))), [[[ALONE, B]], [[A], [EVENTS]], [[], []]], 'a drop on the column lands at its end')
assert.deepEqual(ids(moveNodeTo(page(), ALONE, at('r1', 0, 1))), [[[]], [[A, ALONE, B], [EVENTS]], [[], []]], 'a block may leave its section empty')

// 2. The 12 block cap on the column that takes the block.
const full = page()
full.rows[2].cells[1] = Array.from({ length: 12 }, (_, i) => ({ nid: `nfull${String(i).padStart(6, '0')}`, type: 'text' }))
assert.equal(moveNodeTo(full, A, at('r2', 1, 0)), full, 'a full column of another section must refuse the drop, not drop a block')
assert.equal(moveNodeTo(full, A, at('r2', 1, 12)), full)
assert.deepEqual(ids(moveNodeTo(full, A, at('r2', 0, 0)))[2][0], [A], 'the column beside the full one still takes it')

// 3. Nothing to do, or no such place: the same document comes back.
const start = page()
assert.equal(moveNodeTo(start, ALONE, at('r0', 0, 0)), start, 'a drop on its own place moves nothing')
assert.equal(moveNodeTo(start, ALONE, at('r0', 0, 1)), start, 'a drop on its own column, alone in it, moves nothing')
assert.equal(moveNodeTo(start, A, at('r9', 0, 0)), start, 'a section that does not exist refuses')
assert.equal(moveNodeTo(start, A, at('r0', 1, 0)), start, 'a column that does not exist in that section refuses')
assert.equal(moveNodeTo(start, 'nnotthere01', at('r2', 0, 0)), start, 'an unknown block refuses')

// 4. The caps count the whole page, so a move across sections cannot break them.
const carried = sanitizeNodeLayout(moveNodeTo(page(), EVENTS, at('r0', 0, 0)), 'space')
assert.deepEqual(carried.rows.map((row) => row.cells.map((stack) => stack.map((node) => node.type))), [[['events', 'editorial']], [['text', 'callout'], []], [[], []]], 'the write guard keeps the carried live section, once, where it landed')
const two = page()
two.rows[2].cells[0] = [{ nid: 'nevents0002', type: 'events' }]
const kept = sanitizeNodeLayout(moveNodeTo(two, 'nevents0002', at('r0', 0, 0)), 'space')
assert.equal(kept.rows.flatMap((row) => row.cells.flat()).filter((node) => node.type === 'events').length, 1, 'a drag between sections must never leave two of a capped live section')

// 5. The type-keyed store, through the same rule.
const keyed = [{ id: 'r0', cells: [['editorial']] }, { id: 'r1', cells: [['text', 'callout'], ['events']] }]
assert.deepEqual(dropMoveTarget(keyed, 'text', at('r0', 0, 0)), at('r0', 0, 0), 'the type-keyed store must take a drop in another section')
assert.equal(dropMoveTarget(keyed, 'editorial', at('r0', 0, 1)), null)

// The rail and the two stores.
const read = (file) => fs.readFileSync(file, 'utf8')
const editor = read('components/entity-blocks/space-canvas/space-canvas-editor.tsx')
assert.ok(/moved to \$\{section\}place/.test(editor) && /section \$\{n\}, /.test(editor), 'the move must be said with the section the block went to')
assert.ok(/of section \$\{n\}/.test(editor), 'a full column of another section must be named')
assert.ok(/to\.id !== from\.row\.id \|\| from\.col !== place\.col/.test(editor), 'a full column of another section must be marked full')
assert.ok(/useLayerTouchDrag\(\{[\s\S]*?onDrop: dropBlock/.test(editor) && /dropBlock\(id, target, key\)/.test(editor), 'the mouse and the long press must end in the one drop')
const model = read('components/entity-blocks/space-canvas/canvas-model.ts')
assert.ok(/dropAt: \(key, drop\) => edit\(\(l\) => moveNodeTo\(l, key, drop\)\)/.test(model), 'the node canvas model must drop through the store edit (the one draft save)')
assert.ok(/dropMoveTarget\(layout\.rows, key, drop\)[\s\S]*?mutate\(placeBlock\(/.test(model), 'the type-keyed canvas model must drop through its own store')
console.log('PROG-E6J: a rail tile is dragged between sections in the Space page builder, through the one drop rule and the one draft save')
