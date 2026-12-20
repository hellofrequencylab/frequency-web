// LIVE-4573. Exercise both real editor paths in-process. The unit shards also run the full
// vera-space-authoring.test.tsx integration suite, including the real visual block renderers.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { JSDOM } from 'jsdom'
import { readFileSync } from 'node:fs'

process.env.NODE_ENV = 'test'
const require = createRequire(import.meta.url)
// Use the app's compiler in this process and allow only the fixture dependencies below.
const { transformSync } = require('next/dist/build/swc')
function load(file, dependencies) {
  const { code } = transformSync(readFileSync(file, 'utf8'), {
    filename: file,
    jsc: { parser: { syntax: 'typescript', tsx: file.endsWith('.tsx') }, transform: { react: { runtime: 'automatic' } }, target: 'es2022' },
    module: { type: 'commonjs' },
  })
  const exports = {}
  new Function('require', 'exports', code)(name => {
    assert.ok(Object.hasOwn(dependencies, name), file + ' unexpectedly imported ' + name)
    return dependencies[name]
  }, exports)
  return exports
}
for (const builder of ['node', 'profile']) {
  assert.match(readFileSync('components/entity-blocks/' + builder + '-page-builder.tsx', 'utf8'), /<VeraSpaceAuthoring/)
}
const { window } = new JSDOM('<!doctype html><body></body>', { url: 'https://fixture.invalid/spaces/acme' })
Object.assign(globalThis, { window, document: window.document, HTMLElement: window.HTMLElement, IS_REACT_ACT_ENVIRONMENT: true })
window.HTMLElement.prototype.scrollIntoView = () => {}
const react = require('react')
const { act, createElement: h } = react
const { createRoot } = require('react-dom/client')
const empty = () => null
const deps = {
  react, 'react/jsx-runtime': require('react/jsx-runtime'), 'lucide-react': new Proxy({}, { get: () => empty }),
  'next/navigation': { usePathname: () => '/spaces/acme', useRouter: () => ({ refresh: empty }) },
  'next/dynamic': () => empty, '@/lib/utils': { cn: (...names) => names.join(' ') },
  '@/app/(main)/settings/profile/spotlight-actions': {}, '@/app/(main)/settings/rail-getters': {},
  '@/app/(main)/spaces/[slug]/manage/rail-getters': {}, '@/app/(main)/spaces/[slug]/settings/profile/actions': {},
  '@/components/ui/button': { Button: 'button' }, '@/components/ui/caps-label': { capsLabel: '' },
  '@/components/ui/segmented-control': { SegmentedControl: empty },
  './editor-collab': { EditorCollab: empty }, './space-edit-mode': { setSpaceEditMode: empty },
  './block-edit-panel': { BlockEditPanel: empty }, './block-picker': { BlockPicker: empty },
  './controls/field-controls': { MarginControl: empty }, './spotlight-cap-panel': { SaveErrorOrCapPanel: empty },
  './node-device-controls': { DeviceSwitcher: empty, NodeDeviceNotes: empty },
  './content-block-view': { BlockStyleFrame: ({ children }) => children, ContentBlockView: ({ props }) => h('a', { href: props.buttonUrl }, props.buttonLabel) },
  './design-block-view': { DesignBlockView: ({ props }) => h('div', null, props.text) },
}
for (const path of ['library/asset-ref', 'spotlight/embeds', 'widgets/templates', 'builder/gesture',
  'sites/editor/layer-focus', 'sites/editor/vera-authoring', 'layout/page-chrome']) {
  deps['@/lib/' + path] = load('lib/' + path + '.ts', deps)
}
for (const name of ['registry', 'aliases', 'node-tree', 'block-limits', 'block-content', 'column-drop',
  'layout', 'rows-ops', 'node-ops', 'node-row-ops']) {
  deps['./' + name] = deps['@/lib/entity-blocks/' + name] = load('lib/entity-blocks/' + name + '.ts', deps)
}
for (const path of ['ui/field', 'ui/select', 'studio/vera-authoring']) {
  deps['@/components/' + path] = load('components/' + path + '.tsx', deps)
}
deps['./inspector-model'] = load('lib/builder/inspector-model.ts', deps)
deps['./node-responsive'] = load('lib/builder/node-responsive.ts', deps)
deps['@/lib/builder/node-device-edit'] = load('lib/builder/node-device-edit.ts', deps)
const plan = deps['./vera-space-authoring-plan'] = load('components/entity-blocks/vera-space-authoring-plan.ts', deps)
for (const name of ['node-layout-store', 'profile-layout-context', 'vera-space-authoring-panel',
  'vera-space-authoring', 'profile-page-builder', 'node-page-builder', 'space-page-builder-switch']) {
  deps['./' + name] = load('components/entity-blocks/' + name + '.tsx', deps)
}

const { NodeLayoutProvider, useNodeLayout } = deps['./node-layout-store']
const { EntityLayoutProvider, useProfileLayout } = deps['./profile-layout-context']
const { SpacePageBuilderSwitch } = deps['./space-page-builder-switch']
const words = { title: 'People & places', lead: 'My own voice', story: 'First\nSecond', invite: 'Meet me', button: 'Join', page: 'open-house' }
const palette = new Set(['displayHeading', 'prose', 'callout'])
const trial = (patch, draft = { rows: [], hidden: [] }, allowed = palette) =>
  plan.buildSpaceAdditions(draft, allowed, ['open-house'], { ...words, ...patch }, 'quiet')
for (const patch of [{ title: '' }, { page: 'other' }, { title: '<b>Edited</b>' }, { invite: '&lt;b&gt;Edited&lt;/b&gt;' }, { story: 'a'.repeat(321) }]) assert.ok(trial(patch).error)
assert.ok(trial({}, undefined, new Set(['displayHeading'])).error)
assert.ok(trial({}, { rows: [], hidden: ['callout'] }).error)
assert.ok(trial({}, { rows: [], hidden: [], content: { prose: { text: 'Keep' } } }).error)
assert.ok(trial({}, { rows: Array.from({ length: 23 }, (_, i) => ({ id: 'r' + i, columns: 1, cells: [[]] })), hidden: [] }).error)
assert.deepEqual(plan.eventDestinations(['https://other.example', '/events/wrong?url=x', '/events/user/other']
  .map(href => ({ href, label: 'No' }))), [])

for (const nodes of [true, false]) {
  const seed = {
    matchId: 'acme', customized: true, rows: [{ id: 'r1', columns: 1, cells: [['text']] }], hidden: [],
    content: { text: { text: 'Original' } },
    pickerData: { events: { items: [{ id: 'e1', href: '/events/open-house', label: 'Open house' }] } },
    nodeLayout: nodes ? { rows: [{ id: 'r1', columns: 1, cells: [[{ nid: 'n000001', type: 'text', content: { text: 'Original' } }]] }], bench: [] } : undefined,
  }
  const host = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host)
  const saves = []
  const save = async (...args) => { saves.push(args); return {} }
  let current
  function Observe() {
    const n = useNodeLayout(), legacy = useProfileLayout()
    react.useEffect(() => { current = nodes ? n.layout : legacy })
    return null
  }
  const mount = slug => act(async () => root.render(h(NodeLayoutProvider, { save, key: slug },
    h(EntityLayoutProvider, { save, kind: 'space' }, h(Observe), h(SpacePageBuilderSwitch, { slug, seed })))))
  const button = label => [...host.querySelectorAll('button')].find(b => b.textContent.trim() === label)
  const click = label => act(async () => {
    const target = button(label)
    assert.ok(target, 'Missing control: ' + label)
    target.click()
  })
  async function enter() {
    await click('Build from my words')
    const fields = host.querySelectorAll('[data-vera-rail] input,[data-vera-rail] textarea,[data-vera-rail] select')
    assert.equal(fields.length, 6)
    await act(async () => fields.forEach((field, i) => {
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value').set.call(field, Object.values(words)[i])
      field.dispatchEvent(new window.Event(field.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
    }))
  }
  await mount('other')
  assert.equal(button('Build from my words'), undefined)
  await mount('acme')
  await enter()
  for (const layout of ['Follow theme', 'Centered', 'Bold']) {
    await click(layout)
    const preview = host.querySelector('[aria-label="New blocks"]')
    assert.ok(preview.textContent.includes('People &amp; places') && preview.textContent.includes(words.lead))
    assert.equal(preview.querySelector('a').getAttribute('href'), '/events/open-house')
    assert.equal(current.rows.length, 1)
  }
  await click('Show original')
  assert.ok(button('Add to draft').disabled)
  await click('Bold')
  const title = host.querySelector('[data-vera-rail] input')
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(title, 'Changed')
    title.dispatchEvent(new window.Event('input', { bubbles: true }))
  })
  assert.ok(button('Add to draft').disabled)
  await click('Discard')
  assert.equal(saves.length, 0)
  await enter()
  await click('Centered')
  await click('Add row')
  assert.ok(button('Add to draft').disabled)
  assert.match(host.textContent, /Preview again/)
  const before = current.rows
  await click('Centered')
  await click('Add to draft')
  assert.equal(current.rows.length, 5)
  assert.equal((nodes ? current.rows[2].cells[0][0].style : current.style.displayHeading).align, 'center')
  await click('Add row')
  await click('Undo last change')
  assert.equal(current.rows.length, 5)
  await click('Undo last change')
  assert.deepEqual(current.rows, before)
  await click('Undo last change')
  assert.equal(current.rows.length, 1)
  await enter()
  await click('Bold')
  await click('Add to draft')
  await act(async () => root.unmount()) // flush the regular debounced save
  assert.equal(saves.length, 1)
  for (const value of ['Original', 'People &amp; places', 'My own voice<br><br>First<br>Second', '/events/open-house', 'accent']) {
    assert.ok(JSON.stringify(saves).includes(value), value)
  }
  host.remove()
}
window.close()
console.log('LIVE-4573 passed both Space editors, preview, discard, freshness, draft save and Undo.')
