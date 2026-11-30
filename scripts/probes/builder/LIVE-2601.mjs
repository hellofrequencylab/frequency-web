// LIVE-2601: every named element of the Services blocks moves on the section grid, stored by name. This probe RUNS the
// shipped code (nothing replaced but `server-only` and the quote form's lazy island): it renders the Services hero,
// story and card blocks to HTML, reads which elements they name, then writes a placement through the editor's own
// section reader and drop rule and draws the public sheet from it.
//
// It fails unless:
//   1. the Services hero, story and services blocks each draw one layout root (data-el-root), open their copy column
//      as a group, and name the heading, the line under it, each button, the photo or booking card, and each card;
//   2. a named placement survives the section reader, keeps its row span, and survives a theme switch, while the older
//      DOM path placements are still cleared by it;
//   3. a drop that overlaps a sibling across its row span flows that sibling below instead of stacking on it;
//   4. the public sheet opens the root into 12 columns from 601px up, places each element by name, leaves phone to the
//      block until a phone placement is set, and draws nothing for an untouched section;
//   5. the public page and the editor canvas both use it: the page through sectionNamedPlacementCss, the canvas
//      through the named element handles, and the older grid handles skip a named root.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { registerHooks } from 'node:module'
import { pathToFileURL, fileURLToPath } from 'node:url'
import ts from 'typescript'

const root = process.cwd()
const exists = (file) => fs.existsSync(file) && fs.statSync(file).isFile()
const sourceFile = (base) => [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')].find(exists)
const KEEP = new Set(['components/page-editor/blocks/services.tsx', 'components/page-editor/blocks/midnight.tsx', 'components/sites/inline-text.tsx'])
const standIn = (source) => {
  const names = new Set()
  for (const m of source.matchAll(/^export\s+(?:async\s+)?(?:function|const|let|class)\s+([A-Za-z_$][\w$]*)/gm)) names.add(m[1])
  for (const m of source.matchAll(/^export\s*\{([^}]*)\}/gm)) for (const part of m[1].split(',')) { const name = part.trim().split(/\s+as\s+/).pop()?.trim(); if (name && !name.startsWith('type ')) names.add(name) }
  return [...names].map((name) => `export const ${name} = ${/^[A-Z][A-Z0-9_]+$/.test(name) ? '[]' : '() => null'}`).join('\n') + (/^export\s+default\b/m.test(source) ? '\nexport default () => null' : '')
}
const STUBS = { 'server-only': '', '@/components/sites/services-quote-lazy': 'export const ServicesQuoteForm = () => null' }
registerHooks({
  resolve(spec, context, next) {
    if (spec in STUBS) return { url: `data:text/javascript,${encodeURIComponent(STUBS[spec])}`, shortCircuit: true }
    const from = context.parentURL?.startsWith('file:') ? path.dirname(fileURLToPath(context.parentURL)) : root
    const base = spec.startsWith('@/') ? path.join(root, spec.slice(2)) : spec.startsWith('.') ? path.resolve(from, spec) : null
    const file = base && !base.includes(`${path.sep}node_modules${path.sep}`) ? sourceFile(base) : null
    if (file) return { url: pathToFileURL(file).href, shortCircuit: true }
    // Next's subpath entries ship as `next/headers.js`; Node's ESM resolver wants the extension.
    if (/^next\/[a-z-]+$/.test(spec)) return next(`${spec}.js`, context)
    return next(spec, context)
  },
  load(url, context, next) {
    if (url.startsWith('file:') && url.endsWith('.json') && !url.includes('/node_modules/')) return { format: 'json', source: fs.readFileSync(fileURLToPath(url), 'utf8'), shortCircuit: true }
    if (url.startsWith('file:') && url.endsWith('.css')) return { format: 'module', source: 'export default {}', shortCircuit: true }
    if (!url.startsWith('file:') || !/\.tsx?$/.test(url) || url.includes('/node_modules/')) return next(url, context)
    const file = fileURLToPath(url)
    // Components and server actions the Services blocks do not draw here load as empty stand-ins with the same export
    // names, which keeps this probe's cost to the blocks themselves.
    const rel = path.relative(root, file)
    if ((rel.startsWith('components/') || rel.startsWith('app/')) && !KEEP.has(rel)) return { format: 'module', source: standIn(fs.readFileSync(file, 'utf8')), shortCircuit: true }
    const source = ts.transpileModule(fs.readFileSync(file, 'utf8'), { fileName: file, compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText
    return { format: 'module', source, shortCircuit: true }
  },
})
const load = (file) => import(pathToFileURL(path.join(root, file)).href)
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8')

// 1. The blocks name their elements.
const { createElement } = await import('react')
const { renderToStaticMarkup } = await import('react-dom/server')
const { servicesBlocks } = await load('components/page-editor/blocks/services.tsx')
const draw = (type, props) => {
  const block = servicesBlocks[type]
  assert.ok(block, `${type} is not a Services block`)
  return renderToStaticMarkup(createElement(block.render, { ...block.defaultProps, ...props, id: 'x', metadata: {} }))
}
const names = (html) => [...html.matchAll(/data-el="([^"]+)"/g)].map((m) => m[1])
const roots = (html) => (html.match(/data-el-root/g) ?? []).length
const offers = [{ name: 'Deep clean', meta: '3 hours', price: '$240', href: '' }]
const hero = draw('ServicesHero', { offers, proof: 'Like 4.9 from 212 reviews.', secondaryHref: '/call' })
assert.equal(roots(hero), 1, 'the Services hero has no single layout root, so its heading cannot move')
assert.match(hero, /class="sv-hero-copy" data-el-group/, 'the hero copy column is not a group, so its heading is stuck inside it')
for (const name of ['eyebrow', 'title', 'lead', 'primaryLabel', 'secondaryLabel', 'proof', 'offers']) assert.ok(names(hero).includes(name), `the Services hero does not name its ${name}`)
assert.ok(names(draw('ServicesHero', { look: 'split', image: 'https://example.com/a.jpg' })).includes('image'), 'the split hero does not name its photo')
const story = draw('ServicesStory', { paragraphs: ['One', 'Two'], image: 'https://example.com/a.jpg' })
assert.equal(roots(story), 1, 'the Services story has no layout root')
for (const name of ['eyebrow', 'title', 'paragraphs.0', 'paragraphs.1', 'buttonLabel', 'image']) assert.ok(names(story).includes(name), `the Services story does not name ${name}`)
const services = draw('ServicesList', { rows: [{ name: 'A' }, { name: 'B' }] })
for (const name of ['title', 'buttonLabel', 'rows.0', 'rows.1']) assert.ok(names(services).includes(name), `the Services list does not name ${name}`)
// Every Services block, drawn with two rows, has one layout root and names its elements once each.
const sample = { rows: [{ name: 'A', title: 'A', question: 'Q' }, { name: 'B', title: 'B', question: 'R' }], items: [{ title: 'A' }, { title: 'B' }], offers, image: 'https://example.com/a.jpg', paragraphs: ['One'] }
for (const type of Object.keys(servicesBlocks)) {
  const html = draw(type, sample)
  assert.equal(roots(html), 1, `${type} has ${roots(html)} layout roots; it needs exactly one so its elements can move`)
  assert.ok(names(html).length >= 2, `${type} names fewer than two elements, so nothing in it can be moved`)
  assert.equal(new Set(names(html)).size, names(html).length, `${type} names two elements the same, so a placement would land on both`)
}

// 2. Stored by name, kept through the reader and a theme switch.
const layoutLib = await load('lib/sites/element-layout.ts')
const editorLayout = await load('lib/sites/editor/layout.ts')
const state = await load('lib/sites/editor/state.ts')
const placed = { title: { column: 2, span: 8, row: 1, rowSpan: 2 }, '1.0': { column: 1, span: 6, row: 1 } }
const doc = { root: { props: { websiteLayout: { hero: { desktop: { padding: 32, placements: placed } } } } }, content: [] }
assert.deepEqual(state.sectionDisplay(doc, 'hero', 'desktop').placements?.title, placed.title, 'the section reader drops a named placement')
assert.deepEqual(editorLayout.resetDocumentPlacements(doc).root.props.websiteLayout.hero.desktop, { padding: 32, placements: { title: placed.title } }, 'a theme switch drops named placements, or keeps DOM paths')

// 3. A drop flows an overlapped sibling below.
const base = { title: { column: 1, span: 6, row: 1 }, offers: { column: 7, span: 6, row: 1, rowSpan: 3 }, lead: { column: 1, span: 6, row: 2 } }
const moved = editorLayout.placeElementWithoutOverlap(base, 'lead', { column: 7, span: 6, row: 2 })
assert.ok(moved.offers.row > 2, 'a drop onto a tall card stacks on it instead of flowing it below')

// 4. The public sheet.
const css = layoutLib.sectionNamedPlacementCss('.s.s', { desktop: { placements: { title: { column: 2, span: 8, row: 1 }, offers: { column: 7, span: 6, row: 1, rowSpan: 3 } } } })
assert.ok(css.startsWith('@media(min-width:601px){.s.s [data-el-root]{display:grid;grid-template-columns:repeat(12,minmax(0,1fr))'), 'the public sheet does not open the layout root into 12 columns from 601px up')
assert.ok(css.includes('.s.s [data-el="title"]{grid-column:2/span 8;grid-row:1}') && css.includes('grid-row:1/span 3'), 'the public sheet does not place elements by name with their row span')
assert.ok(!css.includes('max-width:600px'), 'phone loses the block layout before a phone placement is set')
assert.equal(layoutLib.sectionNamedPlacementCss('.s.s', { desktop: { padding: 10, placements: { '1.0': { column: 1, span: 6, row: 1 } } } }), '', 'an untouched section gains named grid rules')

// 5. Both surfaces use it.
assert.match(read('components/sites/website-document.tsx'), /sectionNamedPlacementCss\(`\.\$\{sectionClass\}\.\$\{sectionClass\}`, layout\)/, 'the public page does not draw named placements')
const canvas = read('components/sites/editor/canvas.tsx')
assert.match(canvas, /attachElementHandles\(/, 'the editor canvas has no handles for named elements')
assert.match(canvas, /if \(grid\.closest\('\[data-el-root\]'\)\) continue/, 'the older grid handles also wire a named root, so an element gets two sets of handles')
console.log('LIVE-2601: Services elements move on the section grid by name, on the page and in the editor')
