// PROG-E5C: a public Space page draws a block's tablet and phone settings, behind SPACE_PAGE_DEVICE_OVERRIDES.
// This probe RUNS the shipped rule (lib/builder/node-responsive.ts) and the shipped drawing
// (components/entity-blocks/device-variants.tsx) on Space page nodes, renders them to HTML with React, and
// compiles the shipped classes with the real Tailwind compiler. Nothing is replaced but `server-only`.
//
// It fails unless:
//   1. a node with no overrides, and one whose overrides change nothing, is drawn once, bare, from the node
//      itself (so a page with no per-device settings is the same bytes as before);
//   2. a phone setting draws two copies (desktop and tablet share one), tablet and phone settings draw three,
//      a tablet setting alone leaves the phone on the desktop copy, and each copy holds that device's words;
//   3. the classes that pick the copy compile, and at every width exactly the right copy shows: no width shows
//      two copies of one block and no width shows none;
//   4. only the desktop copy may feed a search snippet, and a hidden copy is `display: none`;
//   5. the Space page reads the settings only when the switch is on, the document has one, and the Space page
//      node render path is on; and the switch is listed blank in .env.example with its gate in RUNBOOKS.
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

const read = (file) => {
  assert.ok(exists(path.join(root, file)), `missing ${file}`)
  return fs.readFileSync(path.join(root, file), 'utf8')
}
read('components/entity-blocks/device-variants.tsx')
const load = (file) => import(pathToFileURL(path.join(root, file)).href)
const { nodeDeviceVariants, hasDeviceOverrides, NODE_DEVICE_MAX_WIDTH } = await load('lib/builder/node-responsive.ts')
const { renderDeviceVariants, DEVICE_COPY_CLASS } = await load('components/entity-blocks/device-variants.tsx')
const { upgradeLayout, allNodes } = await load('lib/entity-blocks/node-tree.ts')
const { sanitizeNodeLayout, resolveNodeRows } = await load('lib/entity-blocks/node-ops.ts')
const { createElement } = await import('react')
const { renderToStaticMarkup } = await import('react-dom/server')
assert.equal(typeof nodeDeviceVariants, 'function', 'lib/builder/node-responsive.ts must export nodeDeviceVariants')

// A Space page document the way it is stored and read: through the upgrade, the Space write guard and the
// resolver the public page uses.
const page = (responsive) => {
  const raw = { rows: [{ id: 'r1', columns: 1, cells: [[{ nid: 'nhead000001', type: 'heading', content: { text: 'Desktop words' }, ...(responsive ? { responsive } : {}) }]] }], bench: [] }
  const rows = resolveNodeRows(sanitizeNodeLayout(upgradeLayout(raw), 'space'), 'space')
  return { rows, node: rows[0].cells[0][0] }
}
const draw = (node) => createElement('p', { key: node.nid }, String(node.content?.text ?? ''))
const html = (node) => renderToStaticMarkup(createElement('main', null, renderDeviceVariants(node, draw)))
const copies = (markup) => [...markup.matchAll(/<div data-device-copy="([^"]+)" class="([^"]+)"( data-nosnippet="")?><p>([^<]*)<\/p><\/div>/g)].map((m) => ({ devices: m[1], cls: m[2], nosnippet: !!m[3], words: m[4] }))

// 1. No overrides: one bare block, from the node itself.
const plain = page()
assert.equal(hasDeviceOverrides(plain.rows), false)
assert.equal(nodeDeviceVariants(plain.node).length, 1)
assert.equal(nodeDeviceVariants(plain.node)[0].node, plain.node, 'a node without overrides must be drawn from the node itself')
const bare = '<main><p>Desktop words</p></main>'
assert.equal(html(plain.node), bare, 'a node without overrides must draw bare, with no wrapper')
const same = page({ phone: { text: 'Desktop words' } })
assert.equal(html(same.node), bare, 'an override equal to desktop must draw one bare block')
const corpus = JSON.parse(read('scripts/entity-layout-corpus.json'))
let corpusNodes = 0
for (const doc of corpus.documents) {
  const layout = upgradeLayout({ rows: doc.rows })
  if (!layout) continue
  for (const node of allNodes(layout)) {
    corpusNodes += 1
    const variants = nodeDeviceVariants(node)
    assert.ok(variants.length === 1 && variants[0].node === node, `frozen corpus ${doc.id}: a stored node must draw once, as itself`)
  }
}
assert.ok(corpusNodes > 50, 'the frozen corpus must have been walked')

// 2. The copies.
const phone = page({ phone: { text: 'Phone words' } })
assert.equal(hasDeviceOverrides(phone.rows), true)
assert.deepEqual(copies(html(phone.node)).map((c) => [c.devices, c.words]), [['desktop tablet', 'Desktop words'], ['phone', 'Phone words']], 'a phone setting must draw two copies, tablet sharing the desktop one')
const both = page({ tablet: { text: 'Tablet words' }, phone: { text: 'Phone words' } })
const three = copies(html(both.node))
assert.deepEqual(three.map((c) => [c.devices, c.words]), [['desktop', 'Desktop words'], ['tablet', 'Tablet words'], ['phone', 'Phone words']])
const tablet = page({ tablet: { text: 'Tablet words' } })
assert.deepEqual(copies(html(tablet.node)).map((c) => [c.devices, c.words]), [['desktop phone', 'Desktop words'], ['tablet', 'Tablet words']], 'a phone inherits desktop, not tablet')
assert.ok(html(both.node).startsWith('<main><div data-device-copies="">'), 'the copies of one block must sit in one wrapper')
for (const variant of nodeDeviceVariants(both.node)) assert.ok(!('responsive' in variant.node), 'a copy must not carry the overrides on')

// 3. The classes compile, and every width shows exactly one copy of the block.
const { compile } = await import('tailwindcss')
const compiler = await compile('@import "tailwindcss";', {
  base: root,
  loadStylesheet: async (id, base) => {
    const file = id.startsWith('tailwindcss') ? path.join(root, 'node_modules', id === 'tailwindcss' ? 'tailwindcss/index.css' : id) : path.join(base, id)
    return { path: file, base: path.dirname(file), content: fs.readFileSync(file, 'utf8') }
  },
})
const tokens = [...new Set(Object.values(DEVICE_COPY_CLASS).flatMap((cls) => cls.split(' ')))]
const css = compiler.build(tokens)
// Each compiled rule as the media conditions it sits under: [{ op: '<' | '>=', px }].
const conditions = new Map()
for (const token of tokens) {
  const selector = `.${token.replace(/[\\[\]:]/g, '\\$&')} {`
  const at = css.indexOf(selector)
  assert.ok(at > 0, `the class ${token} must compile to a rule`)
  assert.ok(/^\s*display: none;/.test(css.slice(at + selector.length)), `the class ${token} must hide and do nothing else`)
  // Walk back through the enclosing blocks to collect the @media conditions.
  const found = []
  let depth = 0
  for (let i = at - 1; i >= 0; i -= 1) {
    if (css[i] === '}') depth += 1
    else if (css[i] === '{') {
      if (depth > 0) depth -= 1
      else {
        const head = css.slice(css.lastIndexOf('\n', i) + 1, i).trim()
        const media = /^@media \(width (<|>=) (\d+)px\)$/.exec(head)
        if (media) found.push({ op: media[1], px: Number(media[2]) })
        else assert.ok(/^@layer utilities$/.test(head), `unexpected rule around ${token}: ${head}`)
      }
    }
  }
  assert.equal(found.length, token.split(':').length - 1, `every width condition of ${token} must compile`)
  conditions.set(token, found)
}
const hidden = (cls, width) => cls.split(' ').some((token) => conditions.get(token).every((c) => (c.op === '<' ? width < c.px : width >= c.px)))
const deviceAt = (width) => (width <= NODE_DEVICE_MAX_WIDTH.phone ? 'phone' : width <= NODE_DEVICE_MAX_WIDTH.tablet ? 'tablet' : 'desktop')
for (const node of [phone.node, both.node, tablet.node]) {
  const drawn = copies(html(node))
  for (let width = 280; width <= 1600; width += 1) {
    const shown = drawn.filter((c) => !hidden(c.cls, width))
    assert.equal(shown.length, 1, `at ${width}px exactly one copy must show, got ${shown.length}`)
    assert.ok(shown[0].devices.split(' ').includes(deviceAt(width)), `at ${width}px the ${deviceAt(width)} copy must show, got ${shown[0].devices}`)
  }
  for (const width of [600.5, 1024.5]) assert.equal(drawn.filter((c) => !hidden(c.cls, width)).length, 1, `at ${width}px exactly one copy must show`)
}

// 4. Snippets: only the copy desktop shows.
assert.deepEqual(three.map((c) => c.nosnippet), [false, true, true], 'only the desktop copy may feed a search snippet')

// 5. Wired behind the switch, and the switch is listed the house way.
const code = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
const renderer = code(read('components/widgets/space-profile/space-profile-modules.tsx'))
assert.ok(/envFlag\('SPACE_PAGE_DEVICE_OVERRIDES'\) &&\s+hasDeviceOverrides\(gridRows\) &&\s+\(await renderPathEnabled\('space_profile'\)\)/.test(renderer), 'the Space page must read overrides only with the switch on, an override present and the node render path on')
assert.ok(/deviceOverrides \? renderDeviceVariants\(node, draw\) : draw\(node\)/.test(renderer), 'off, the Space page must draw the node exactly as before')
assert.equal((renderer.match(/SPACE_PAGE_DEVICE_OVERRIDES/g) ?? []).length, 1)
assert.ok(!/process\.env/.test(code(read('components/entity-blocks/device-variants.tsx'))), 'the drawing must not read the environment itself')
assert.ok(/^SPACE_PAGE_DEVICE_OVERRIDES=$/m.test(read('.env.example')), 'the switch must be listed blank in .env.example')
const runbooks = read('docs/RUNBOOKS.md')
assert.ok(/## Per-device settings on Space pages/.test(runbooks) && /`SPACE_PAGE_DEVICE_OVERRIDES` \(blank by default/.test(runbooks) && /Gate to turn it on, in this order/.test(runbooks.split('## Per-device settings on Space pages')[1] ?? ''), 'the activation gate must live in docs/RUNBOOKS.md')

console.log(`PROG-E5C: a public Space page draws tablet and phone settings behind its switch; ${corpusNodes} frozen corpus nodes draw once, as themselves`)
