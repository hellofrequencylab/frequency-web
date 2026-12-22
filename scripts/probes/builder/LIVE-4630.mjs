// LIVE-4630 (PROG-E6): a keyboard way across sections in the Space page builder rail. This probe RUNS the shipped
// rules (the repo's own code, nothing replaced but `server-only`) and reads the rail's wiring.
//
// It fails unless:
//   1. Alt and Down from the last place of a column names the start of the same column of the next section, and
//      Alt and Up from the first place names its end in the section above (the column clamped to what is there);
//   2. a block with room left in its own column, a block in the first section going up or the last going down,
//      and a block that is not placed get no section step (the ordinary nudge keeps them);
//   3. whether the block lands is the drag's own rule (dropMoveTarget): a column holding 12 blocks refuses;
//   4. the step, applied through the drag's move (moveNodeTo) and the Space write guard, keeps the block and its
//      words in the new section;
// and that the rail's Alt and Up or Down tries the section step first, through dropTarget and dropAt (the one draft
// write), says the move, and says why a full column refused.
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

const drop = await load('lib/entity-blocks/column-drop.ts')
assert.equal(typeof drop.sectionStepDrop, 'function', 'there is no section step: Alt and Up or Down stops at the end of a column')
const { sectionStepDrop, dropMoveTarget, MAX_STACK } = drop
const { moveNodeTo, sanitizeNodeLayout } = await load('lib/entity-blocks/node-ops.ts')

const keys = (layout) => layout.rows.map((row) => ({ id: row.id, cells: row.cells.map((stack) => stack.map((n) => n.nid)) }))
const A = 'ntext000001', B = 'ncallout001', ALONE = 'nalone00001', RIGHT = 'nright00001'
const page = (left) => ({
  rows: [
    { id: 'r0', columns: 1, cells: [[{ nid: ALONE, type: 'editorial' }]] },
    { id: 'r1', columns: 2, cells: [left ?? [{ nid: A, type: 'text', content: { text: 'Left words' } }, { nid: B, type: 'callout' }], [{ nid: RIGHT, type: 'quote' }]] },
  ],
  bench: [],
})

// 1. The places named.
const rows = keys(page())
assert.deepEqual(sectionStepDrop(rows, ALONE, 1), { rowId: 'r1', col: 0, index: 0 }, 'Alt and Down past the end of a column does not name the next section')
assert.deepEqual(sectionStepDrop(rows, A, -1), { rowId: 'r0', col: 0, index: 1 }, 'Alt and Up from the top of a column does not name the end of the section above')
assert.deepEqual(sectionStepDrop(rows, RIGHT, -1), { rowId: 'r0', col: 0, index: 1 }, 'the column is not clamped to the columns the section above has')
// 2. No step.
for (const [key, dir] of [[A, 1], [B, -1], [ALONE, -1], [B, 1], ['nmissing001', 1]])
  if (!(key === B && dir === 1)) assert.equal(sectionStepDrop(rows, key, dir), null, `${key} ${dir} should get no section step`)
assert.equal(sectionStepDrop(rows, B, 1), null, 'the last section has no section below it')
// 3. A full column refuses through the drag's rule.
const twelve = Array.from({ length: MAX_STACK }, (_, i) => ({ nid: `nfull${String(i).padStart(6, '0')}`, type: 'text' }))
const full = keys(page(twelve))
const place = sectionStepDrop(full, ALONE, 1)
assert.ok(place, 'a step into a full column is not even offered, so it cannot be refused with a reason')
assert.equal(dropMoveTarget(full, ALONE, place), null, 'a column holding 12 blocks takes a block from the section above')
// 4. The move through the drag's own write.
const moved = sanitizeNodeLayout(moveNodeTo(page(), A, sectionStepDrop(rows, A, -1)), 'space')
assert.deepEqual(keys(moved).map((r) => r.cells), [[[ALONE, A]], [[B], [RIGHT]]], 'the section step did not move the block into the section above')
assert.deepEqual(moved.rows[0].cells[0][1].content, { text: 'Left words' }, 'the block lost its words crossing sections')

// The rail's wiring.
const editor = fs.readFileSync(path.join(root, 'components/entity-blocks/space-canvas/space-canvas-editor.tsx'), 'utf8')
assert.match(editor, /sectionStepDrop\(/, 'the Space page builder rail does not ask for the section step')
assert.match(editor, /plan\.kind === 'move'\)\s*\{\s*if \(!onStepSection\(key, plan\.direction\)\) model\.nudge/, 'Alt and Up or Down does not try the section step before the nudge')
const step = editor.slice(editor.indexOf('const onStepSection'), editor.indexOf('const onTilesKey'))
assert.match(step, /model\.dropTarget\(key, place\)/, 'the section step does not ask the drag rule whether the block lands')
assert.match(step, /model\.dropAt\(key, place\)/, 'the section step does not go through the drag move (the one draft write)')
assert.match(step, /stayed\(key, place\)/, 'a refused section step is not said')
assert.match(step, /setMoveSaid\(`\$\{name\} moved to \$\{section\}place/, 'the section step is not said')
console.log('LIVE-4630 ✓ Alt and Up or Down crosses sections in the Space page builder rail through the drag rule')
