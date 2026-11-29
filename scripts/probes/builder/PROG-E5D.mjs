// PROG-E5D: the Space page builder gets per-device settings. A device switcher (Desktop, Tablet, Phone)
// previews the page for that device; an edit on Tablet or Phone is stored for that device only, as the fields
// that differ from desktop; the selected block says where each setting comes from (Set for phone, Set for
// tablet, Inherited from desktop) with a Reset to desktop. All of it only while SPACE_PAGE_DEVICE_OVERRIDES is
// on, the same switch the public page reads (PROG-E5C).
//
// This probe RUNS the shipped edit rule (lib/builder/node-device-edit.ts) on a Space page document, pushes
// the result through the Space write guard (what the builder's one draft save stores) and on to the public
// page's per-device copies, and renders the shipped switcher and notes with React. Nothing is replaced but
// `server-only`. It then checks the wiring: controls only behind the switch, every write through the one rule.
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
    // The kit's segmented control also exports a link form; plain Node needs the file extension Next omits.
    if (spec === 'next/link') return next('next/link.js', context)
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

const read = (file) => {
  assert.ok(exists(path.join(root, file)), `missing ${file}`)
  return fs.readFileSync(path.join(root, file), 'utf8')
}
read('lib/builder/node-device-edit.ts')
const load = (file) => import(pathToFileURL(path.join(root, file)).href)
const { setNodeDeviceField, setNodeDeviceContent, resetNodeDeviceField, nodeContentFor, nodeFieldSources, editDeviceFor } = await load('lib/builder/node-device-edit.ts')
const { nodeDeviceVariants } = await load('lib/builder/node-responsive.ts')
const { upgradeLayout, allNodes } = await load('lib/entity-blocks/node-tree.ts')
const { sanitizeNodeLayout, setNodeContent } = await load('lib/entity-blocks/node-ops.ts')
const { DeviceSwitcher, NodeDeviceNotes, deviceHint } = await load('components/entity-blocks/node-device-controls.tsx')
const { breakpointSourceLabel } = await load('lib/sites/editor/breakpoint-source.ts')
const { createElement } = await import('react')
const { renderToStaticMarkup } = await import('react-dom/server')

const HERO = 'nhero000001', EVENTS = 'nevents0001'
const page = () => upgradeLayout({
  rows: [
    { id: 'r1', columns: 1, cells: [[{ nid: HERO, type: 'photoHero', content: { title: 'Hello', subtitle: 'Come in' } }]] },
    { id: 'r2', columns: 1, cells: [[{ nid: EVENTS, type: 'events', content: { title: 'What is on' } }]] },
  ],
  bench: [],
})
const at = (layout, nid) => allNodes(layout).find((n) => n.nid === nid)
// What the builder's one draft save stores: the Space write guard.
const stored = (layout) => sanitizeNodeLayout(layout, 'space')

// 1. Desktop is what it was.
const before = setNodeContent(page(), HERO, { title: 'Hi', subtitle: 'Come in' })
const desktop = setNodeDeviceField(page(), HERO, 'desktop', 'title', 'Hi')
assert.equal(JSON.stringify(desktop), JSON.stringify(before), 'a desktop edit must write the document it wrote before this change')
assert.equal(JSON.stringify(setNodeDeviceContent(page(), HERO, 'desktop', { title: 'Hi', subtitle: 'Come in' })), JSON.stringify(before))
assert.ok(!JSON.stringify(stored(desktop)).includes('responsive'), 'a page that never uses a device setting must save with no `responsive` field')
let corpusNodes = 0
for (const doc of JSON.parse(read('scripts/entity-layout-corpus.json')).documents) {
  const layout = upgradeLayout({ rows: doc.rows })
  if (!layout) continue
  for (const node of allNodes(layout)) {
    corpusNodes += 1
    if (!node.content) continue
    for (const device of ['desktop', 'tablet', 'phone']) assert.equal(nodeContentFor(node, device), node.content, `frozen corpus ${doc.id}: a stored node must be shown as its own content on ${device}`)
  }
}
assert.ok(corpusNodes > 50, 'the frozen corpus must have been walked')

// 2. A phone edit is a sparse setting for the phone only, and it reaches the saved draft and the public page.
let phone = setNodeDeviceField(page(), HERO, 'phone', 'title', 'Hi')
assert.deepEqual(at(phone, HERO).content, { title: 'Hello', subtitle: 'Come in' }, 'a phone edit must leave desktop content alone')
assert.deepEqual(at(phone, HERO).responsive, { phone: { title: 'Hi' } }, 'a phone edit must store only the field that differs')
assert.deepEqual(nodeContentFor(at(phone, HERO), 'phone'), { title: 'Hi', subtitle: 'Come in' })
assert.equal(nodeContentFor(at(phone, HERO), 'tablet'), at(phone, HERO).content, 'tablet must still show desktop')
phone = setNodeDeviceField(phone, HERO, 'phone', 'subtitle', '')
phone = setNodeDeviceField(phone, HERO, 'tablet', 'title', 'Mid')
const saved = stored(phone)
assert.deepEqual(at(saved, HERO).responsive, { tablet: { title: 'Mid' }, phone: { title: 'Hi', subtitle: '' } }, 'the saved draft must carry each device bag, a blanked word field included')
assert.deepEqual(at(saved, HERO).content, { title: 'Hello', subtitle: 'Come in' })
assert.deepEqual(
  nodeDeviceVariants(at(saved, HERO)).map((v) => [v.devices.join(' '), v.node.content.title, v.node.content.subtitle]),
  [['desktop', 'Hello', 'Come in'], ['tablet', 'Mid', 'Come in'], ['phone', 'Hi', '']],
  'the public page must draw what the builder set (PROG-E5C)',
)
const same = page()
assert.equal(setNodeDeviceField(same, HERO, 'phone', 'title', 'Hello'), same, 'a value equal to desktop must not be stored')
assert.deepEqual(setNodeDeviceContent(page(), HERO, 'phone', { title: 'Hi', subtitle: 'Come in' }), setNodeDeviceField(page(), HERO, 'phone', 'title', 'Hi'), 'the whole-bag write of the rail and a one-field write must agree')

// 3. Reset to desktop clears one setting, keeps the rest, and leaves no residue.
const one = resetNodeDeviceField(phone, HERO, 'phone', 'title')
assert.deepEqual(at(one, HERO).responsive, { tablet: { title: 'Mid' }, phone: { subtitle: '' } })
const none = resetNodeDeviceField(resetNodeDeviceField(one, HERO, 'phone', 'subtitle'), HERO, 'tablet', 'title')
assert.deepEqual(none, page(), 'resetting every setting must give back the document as it was')
assert.equal(resetNodeDeviceField(none, HERO, 'phone', 'title'), none)

// 4. A block that draws live data is the same on every device.
assert.equal(editDeviceFor('events', 'phone'), 'desktop')
const ev = setNodeDeviceField(page(), EVENTS, 'phone', 'title', 'Soon')
assert.deepEqual(at(ev, EVENTS).content, { title: 'Soon' })
assert.ok(!('responsive' in at(ev, EVENTS)), 'a live data block must not take a device setting the builder cannot preview')

// 5. The notes, in the website builder's words, and the switcher: the shipped components, rendered.
assert.deepEqual(nodeFieldSources(at(phone, HERO), 'phone', ['title', 'image']), [{ key: 'title', source: 'phone' }, { key: 'image', source: null }])
const notes = (device, node) => renderToStaticMarkup(createElement(NodeDeviceNotes, { node, device, onReset() {} }))
const phoneNotes = notes('phone', at(phone, HERO))
assert.ok(
  /data-breakpoint-source="title" data-source="phone">[\s\S]*?Set for phone[\s\S]*?<button type="button" aria-label="Reset [^"]+ to desktop"[^>]*>Reset to desktop<\/button>/.test(phoneNotes),
  'a phone setting must say Set for phone and offer Reset to desktop',
)
assert.equal(breakpointSourceLabel('phone', 'phone'), 'Set for phone', 'the words are the website builder`s own')
assert.ok(notes('tablet', at(phone, HERO)).includes('Set for tablet'), 'a tablet setting must say Set for tablet')
const inherited = notes('phone', at(page(), HERO))
assert.ok(inherited.includes('Inherited from desktop') && !inherited.includes('<button'), 'an inherited setting must say so and offer no reset')
assert.equal(notes('desktop', at(phone, HERO)), '', 'desktop must show no notes')
assert.ok(notes('phone', at(page(), EVENTS)).includes('This block is the same on every device.'))
const switcher = renderToStaticMarkup(createElement(DeviceSwitcher, { device: 'phone', onDevice() {} }))
const segments = [...switcher.matchAll(/<button type="button" aria-pressed="(true|false)" class="([^"]*)">[\s\S]*?<\/svg>([A-Za-z]+)<\/button>/g)]
assert.deepEqual(segments.map((m) => [m[3], m[1]]), [['Desktop', 'false'], ['Tablet', 'false'], ['Phone', 'true']], 'the switcher must offer Desktop, Tablet and Phone and mark the one in view')
assert.ok(/data-segmented="buttons" aria-label="Device"/.test(switcher), 'the switcher must be the kit segmented control, named Device')
assert.ok(segments.every((m) => /\btap-target\b/.test(m[2])), 'each device button must be a touch-size target')
assert.ok(!new RegExp('[\\u2014\\u2013]').test(deviceHint('desktop') + deviceHint('tablet') + deviceHint('phone')), 'no dashes in the copy')

// 6. Wired: the controls only behind the switch, every write through the one rule and the store's one save.
const code = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
const getter = code(read('app/(main)/spaces/[slug]/manage/rail-getters.ts'))
assert.ok(/nodePath && envFlag\('SPACE_PAGE_DEVICE_OVERRIDES'\) \? \{ deviceSettings: true \}/.test(getter), 'the rail must be told about device settings only behind the switch and the node path')
const section = code(read('components/entity-blocks/space-canvas/space-canvas-editor-section.tsx'))
assert.ok(/deviceSettings=\{nodePath && envFlag\('SPACE_PAGE_DEVICE_OVERRIDES'\)\}/.test(section), 'the two-pane editor must be told only behind the switch and the node path')
const preview = code(read('components/spaces/owner-space-layout-preview.tsx'))
assert.ok(/deviceSettings=\{envFlag\('SPACE_PAGE_DEVICE_OVERRIDES'\)\}/.test(preview), 'the owner view must read the same switch')
const rail = code(read('components/entity-blocks/node-page-builder.tsx'))
assert.ok(/\{deviceSettings && kind === 'space' \? <DeviceSwitcher device=\{device\} onDevice=\{store\.setDevice\} \/> : null\}/.test(rail), 'the rail must show the switcher only when told to')
assert.ok(/const device = \(deviceSettings && store\?\.device\) \|\| 'desktop'/.test(rail), 'the rail must stay on desktop while the switch is off')
assert.ok(
  /device === 'desktop' \? setNodeContent\(l, nid, Object\.keys\(props\)\.length \? props : undefined\) : setNodeDeviceContent\(l, nid, device, props\)/.test(rail),
  'a rail edit on desktop must be the write it was; on a device it must go through the one rule',
)
assert.ok(/mutate\(\(l\) => resetNodeDeviceField\(l, node\.nid, device, key\)\)/.test(rail))
const grid = code(read('components/entity-blocks/live-node-grid.tsx'))
assert.ok(/store\?\.edit\(\(current\) => \{/.test(grid) && /if \(device !== 'desktop'\) return setNodeDeviceField\(current, nid, device, key, value\)/.test(grid) && /return setNodeContent\(current, nid,/.test(grid), 'an in-place edit on the page must go through the store edit: the one rule on a device, the write it was on desktop')
assert.ok(/nodeContentFor\(stored, device\)/.test(grid) && /maxWidth: BUILDER_DEVICE_WIDTH\[device\]/.test(grid), 'the page must draw each block for the device, at the device width')
assert.ok(/if \(editable \|\| device !== 'desktop' \|\| !deviceSettings\) return drawBlock\(node\)/.test(grid), 'off, the owner view must draw exactly one copy')
const model = code(read('components/entity-blocks/space-canvas/canvas-model.ts'))
assert.ok(/setField: \(key, field, value\) => edit\(\(l\) => setNodeDeviceField\(l, key, device, field, value\)\)/.test(model), 'the two-pane editor must write through the one rule and the store edit')
const view = code(read('components/entity-blocks/space-canvas/space-canvas-editor.tsx'))
assert.ok(/const devices = deviceSettings \? model\.devices : undefined/.test(view), 'the two-pane editor must show device controls only when told to')
const store = code(read('components/entity-blocks/node-layout-store.tsx'))
assert.ok(/useState<BuilderDevice>\('desktop'\)/.test(store) && /setDevice\('desktop'\)/.test(store), 'the store must start on desktop and go back to it for another Space')
assert.ok(/import type \{ BuilderDevice \} from '@\/lib\/builder\/state'/.test(store) && !/^import \{[^}]*\} from '@\/lib\/builder/m.test(store), 'the store is in the app shell: it may import the device TYPE only')
const runbooks = read('docs/RUNBOOKS.md')
assert.ok(/In the builder \(PROG-E5D\)/.test(runbooks), 'the RUNBOOKS entry must cover the builder controls')

console.log(`PROG-E5D: the Space page builder previews and edits a page per device, behind the same switch as the public page; ${corpusNodes} frozen corpus nodes read as themselves`)
