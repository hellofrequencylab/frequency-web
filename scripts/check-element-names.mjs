// check:element-names (LIVE-2600, ADR-1998): every block in a named family draws exactly one layout root (data-el-root) and
// names at least two elements (data-el), each once, so the website editor can move every element of it on the section grid.
// Renders each block's real component with its defaults plus two sample rows; components the blocks only embed (forms, server
// actions) load as empty stand-ins with the same export names. Families listed in NAMED are held; a new block in one of them
// that draws no root, or names an element twice, fails. Add a family to NAMED in the change that names it.
//
//   node scripts/check-element-names.mjs            every family in NAMED
//   node scripts/check-element-names.mjs new-world  one family, or several (a row's probe)
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { registerHooks } from 'node:module'
import { pathToFileURL, fileURLToPath } from 'node:url'
import ts from 'typescript'

/** Block files whose every block is named, with the export that holds their registry. */
const NAMED = {
  services: 'servicesBlocks',
  'new-world': 'newWorldBlocks',
  'temple-kit': 'templeKitComponents',
  'temple-kit-inner': 'templeKitInnerComponents',
  'temple-kit-inner-b': 'templeKitInnerBComponents',
  'temple-kit-inner-c': 'templeKitInnerCComponents',
  'temple-kit-inner-d': 'templeKitInnerDComponents',
}

const root = process.cwd()
const exists = (file) => fs.existsSync(file) && fs.statSync(file).isFile()
const sourceFile = (base) => [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')].find(exists)
const only = process.argv.slice(2)
const families = only.length ? Object.fromEntries(only.map((family) => [family, NAMED[family]])) : NAMED
for (const [family, exported] of Object.entries(families)) assert.ok(exported, `${family} is not a named block family; add it to NAMED in scripts/check-element-names.mjs`)
// Block files share helpers with each other, so every block file loads for real; other components load as stand-ins.
const KEEP = (rel) => rel.startsWith('components/page-editor/blocks/') || rel === 'components/sites/inline-text.tsx'
const standIn = (source) => {
  const names = new Set()
  for (const m of source.matchAll(/^export\s+(?:async\s+)?(?:function|const|let|class)\s+([A-Za-z_$][\w$]*)/gm)) names.add(m[1])
  for (const m of source.matchAll(/^export\s*\{([^}]*)\}/gm)) for (const part of m[1].split(',')) { const name = part.trim().split(/\s+as\s+/).pop()?.trim(); if (name && !name.startsWith('type ')) names.add(name) }
  return [...names].map((name) => `export const ${name} = ${/^[A-Z][A-Z0-9_]+$/.test(name) ? '[]' : '() => null'}`).join('\n') + (/^export\s+default\b/m.test(source) ? '\nexport default () => null' : '')
}
registerHooks({
  resolve(spec, context, next) {
    if (spec === 'server-only') return { url: 'data:text/javascript,', shortCircuit: true }
    const from = context.parentURL?.startsWith('file:') ? path.dirname(fileURLToPath(context.parentURL)) : root
    const base = spec.startsWith('@/') ? path.join(root, spec.slice(2)) : spec.startsWith('.') ? path.resolve(from, spec) : null
    const file = base && !base.includes(`${path.sep}node_modules${path.sep}`) ? sourceFile(base) : null
    if (file) return { url: pathToFileURL(file).href, shortCircuit: true }
    if (/^next\/[a-z-]+$/.test(spec)) return next(`${spec}.js`, context)
    return next(spec, context)
  },
  load(url, context, next) {
    if (url.startsWith('file:') && url.endsWith('.json') && !url.includes('/node_modules/')) return { format: 'json', source: fs.readFileSync(fileURLToPath(url), 'utf8'), shortCircuit: true }
    if (url.startsWith('file:') && url.endsWith('.css')) return { format: 'module', source: 'export default {}', shortCircuit: true }
    if (!url.startsWith('file:') || !/\.tsx?$/.test(url) || url.includes('/node_modules/')) return next(url, context)
    const file = fileURLToPath(url)
    const rel = path.relative(root, file)
    if ((rel.startsWith('components/') || rel.startsWith('app/')) && !KEEP(rel)) return { format: 'module', source: standIn(fs.readFileSync(file, 'utf8')), shortCircuit: true }
    const source = ts.transpileModule(fs.readFileSync(file, 'utf8'), { fileName: file, compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText
    return { format: 'module', source, shortCircuit: true }
  },
})

const { createElement } = await import('react')
const { renderToStaticMarkup } = await import('react-dom/server')
const row = (n) => ({ name: n, title: n, question: `${n}?`, answer: 'Yes', who: n, quote: 'Good', value: '9', label: n, text: n, day: 'Mon', image: 'https://example.com/a.jpg' })
const sample = { rows: [row('A'), row('B')], items: [row('A'), row('B')], images: [{ image: 'https://example.com/a.jpg' }, { image: 'https://example.com/b.jpg' }], ways: [row('A'), row('B')], facts: [row('A'), row('B')], chips: [row('A')], offers: [row('A')], paragraphs: ['One', 'Two'], image: 'https://example.com/a.jpg', quote: 'Words', title: 'Title' }
const { JSDOM } = await import('jsdom')
/** The names the editor places: the same rule as namedLayoutElements, every [data-el] whose ancestors up to the root are groups. */
const placed = (html) => {
  const doc = new JSDOM(`<body>${html}</body>`).window.document
  const roots = [...doc.querySelectorAll('[data-el-root]')]
  return { roots: roots.length, names: roots.flatMap((layoutRoot) => [...layoutRoot.querySelectorAll('[data-el]')].filter((node) => {
    let parent = node.parentElement
    while (parent && parent !== layoutRoot) { if (!parent.hasAttribute('data-el-group') || parent.hasAttribute('data-el')) return false; parent = parent.parentElement }
    return parent === layoutRoot
  }).map((node) => node.getAttribute('data-el'))) }
}
const failures = []
let blocks = 0
for (const [family, exported] of Object.entries(families)) {
  const registry = (await import(pathToFileURL(path.join(root, `components/page-editor/blocks/${family}.tsx`)).href))[exported]
  assert.ok(registry && typeof registry === 'object', `components/page-editor/blocks/${family}.tsx has no ${exported}`)
  for (const [type, block] of Object.entries(registry)) {
    blocks++
    // Every text field filled, so an optional element (an eyebrow, a footnote) is drawn and held like the rest.
    const filled = Object.fromEntries(Object.entries(block.fields ?? {}).filter(([, f]) => f?.type === 'text' || f?.type === 'textarea').map(([k]) => [k, /href$/i.test(k) ? '/sample' : `Sample ${k}`]))
    const html = renderToStaticMarkup(createElement(block.render, { ...block.defaultProps, ...filled, ...sample, id: 'x', metadata: {}, now: new Date('2026-12-01T12:00:00Z') }))
    if (!html) continue // a block with nothing honest to draw draws nothing; there is nothing to place
    const { roots, names: named } = placed(html)
    if (roots !== 1) failures.push(`${type}: ${roots} layout roots; it needs exactly one`)
    else if (named.length < 2) failures.push(`${type}: names ${named.length} element(s); it needs at least two`)
    const twice = named.filter((n, i) => named.indexOf(n) !== i)
    if (twice.length) failures.push(`${type}: names ${[...new Set(twice)].join(', ')} more than once, so a placement would land on both`)
  }
}
if (failures.length) {
  console.error(`check:element-names: ${failures.length} block(s) cannot move every element:\n  ${failures.join('\n  ')}`)
  process.exit(1)
}
console.log(`check:element-names: ${blocks} block(s) in ${Object.keys(families).join(', ')} draw one layout root and name their elements once each`)
