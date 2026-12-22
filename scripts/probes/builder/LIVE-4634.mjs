// LIVE-4634 (part of PROG-E5): in the Space page builder's per-device settings, a list a person fills item by
// item (links, gallery images, features, cards) emptied on Tablet or Phone must stay empty on that device. It
// used to go back to the desktop list twice over: the edit rule dropped the empty list from the device bag, and
// the Space write guard dropped it again on save.
//
// This probe RUNS the shipped edit rule (lib/builder/node-device-edit.ts), pushes the result through the Space
// write guard (what the builder's one draft save stores) and on to the public page's per-device copies. Nothing
// is replaced but `server-only`. No vitest.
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
const { setNodeDeviceField, setNodeDeviceContent, resetNodeDeviceField, nodeContentFor } = await load('lib/builder/node-device-edit.ts')
const { nodeDeviceVariants } = await load('lib/builder/node-responsive.ts')
const { upgradeLayout, allNodes } = await load('lib/entity-blocks/node-tree.ts')
const { sanitizeNodeLayout } = await load('lib/entity-blocks/node-ops.ts')

const N = 'nlist000001'
const doc = (type, content) => upgradeLayout({ rows: [{ id: 'r1', columns: 1, cells: [[{ nid: N, type, content }]] }], bench: [] })
const at = (layout) => allNodes(layout).find((n) => n.nid === N)
const stored = (layout) => sanitizeNodeLayout(layout, 'space')

const LISTS = [
  ['links', 'items', [{ label: 'Book a call', url: 'https://example.com/book' }]],
  ['gallery', 'images', ['https://example.com/a.jpg']],
  ['features', 'items', [{ title: 'Calm', text: 'A quiet room' }]],
  ['cardGrid', 'cards', [{ title: 'Retreat', text: 'Three days away' }]],
]
for (const [type, key, list] of LISTS) {
  const base = doc(type, { [key]: list })
  // In the builder: the phone shows no list, desktop and tablet keep it, and the setting is the phone's own.
  const edited = setNodeDeviceField(base, N, 'phone', key, [])
  assert.deepEqual(at(edited).responsive, { phone: { [key]: [] } }, `${type}: the ${key} list emptied on a phone must be stored for the phone as an empty list`)
  assert.deepEqual(nodeContentFor(at(edited), 'phone')[key], [], `${type}: the phone preview must show no ${key}`)
  assert.equal(nodeContentFor(at(edited), 'tablet')[key].length, list.length, `${type}: the tablet keeps the desktop list`)
  assert.deepEqual(at(setNodeDeviceContent(base, N, 'phone', {})).responsive, { phone: { [key]: [] } }, `${type}: a whole-bag phone write without the list must hide it on the phone`)
  // On save and on the public page.
  const saved = stored(edited)
  assert.deepEqual(at(saved).responsive, { phone: { [key]: [] } }, `${type}: the Space write guard must keep the phone's empty list`)
  assert.ok(Array.isArray(at(saved).content?.[key]) && at(saved).content[key].length === list.length, `${type}: desktop content keeps its list`)
  const variants = nodeDeviceVariants(at(saved))
  assert.deepEqual(variants.map((v) => v.devices), [['desktop', 'tablet'], ['phone']], `${type}: the public page must draw a separate phone copy`)
  assert.deepEqual(variants[1].node.content?.[key], [], `${type}: the public phone copy must have no ${key}`)
  // Reset to desktop leaves no residue.
  assert.ok(!('responsive' in at(resetNodeDeviceField(edited, N, 'phone', key))), `${type}: reset to desktop must leave no device setting`)
}

// What does not change: desktop content stays sparse, an empty list where desktop has none stores nothing, and
// a picker (empty means "show every item") never takes an empty device setting.
const none = doc('links', {})
assert.equal(setNodeDeviceField(none, N, 'phone', 'items', []), none, 'an empty list where desktop has none stores nothing')
assert.ok(!('content' in at(stored(doc('links', { items: [] })))), 'desktop content never stores an empty list')
const picker = stored(upgradeLayout({ rows: [{ id: 'r1', columns: 1, cells: [[{ nid: N, type: 'events', responsive: { phone: { items: [] } } }]] }], bench: [] }))
assert.ok(!('responsive' in at(picker)), 'a picker (empty means every item) must never keep an empty device setting')
const notList = stored(upgradeLayout({ rows: [{ id: 'r1', columns: 1, cells: [[{ nid: N, type: 'links', responsive: { phone: { items: [], linkStyle: [] } } }]] }], bench: [] }))
assert.deepEqual(at(notList).responsive, { phone: { items: [] } }, 'only an authored list field may hold an empty list on a device')

console.log(`LIVE-4634: a list emptied on a device stays empty there, in the builder, on save and on the public page (${LISTS.length} list blocks)`)
