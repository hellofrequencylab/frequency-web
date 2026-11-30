// check:element-names (LIVE-2600, ADR-1998): every block in a named family draws exactly one layout root (data-el-root) and
// names every element the grid would place (data-el), each once, so the website editor can move every element of it on the
// section grid. A visible child of the root, or of an opened group (data-el-group), with no name fails. Renders each block's real
// component in every look it offers (each select and radio option), with its text fields filled and two sample rows; components
// the blocks only embed (forms, client boards) load as empty stand-ins with the same export names. Families listed in NAMED are
// held. Add a family to NAMED in the change that names it.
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
  'network-kit': 'networkKitComponents',
  'network-kit-more': 'networkKitMoreComponents',
  'network-kit-inner': 'networkKitInnerComponents',
  designer: 'designerComponents',
  linktree: 'linktreeComponents',
  temple: 'templeComponents',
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
const row = (n) => ({ name: n, title: n, q: `${n}?`, a: 'Yes', question: `${n}?`, answer: 'Yes', who: n, quote: 'Good', value: '9', label: n, text: n, day: 'Mon', image: 'https://example.com/a.jpg' })
const sample = { rows: [row('A'), row('B')], items: [row('A'), row('B')], images: [{ image: 'https://example.com/a.jpg' }, { image: 'https://example.com/b.jpg' }], ways: [row('A'), row('B')], facts: [row('A'), row('B')], chips: [row('A')], offers: [row('A')], stats: [row('A'), row('B')], people: [row('A'), row('B')], paragraphs: ['One', 'Two'], image: 'https://example.com/a.jpg', quote: 'Words', title: 'Title' }
/** The Space's own rows, as the live blocks read them from the page's data bag, so a block that draws only live rows is held too. */
const event = (id, day) => ({ id, slug: id, title: `Gathering ${id}`, startsAt: `2026-12-${day}T18:00:00`, endsAt: `2026-12-${day}T20:00:00`, location: 'The hall', priceLabel: '$10', isCancelled: false })
const LIVE = {
  space: {
    events: [event('e1', '05'), event('e2', '12')],
    faqs: [{ id: 'f1', question: 'Who is it for?', answer: 'Anyone.' }, { id: 'f2', question: 'What to bring?', answer: 'Water.' }],
    reviews: { average: 4.9, count: 2, latest: [{ id: 'r1', rating: 5, body: 'Good room.', author: { displayName: 'Ana' } }, { id: 'r2', rating: 5, body: 'Kind people.', author: { displayName: 'Bo' } }] },
    highlights: [{ label: 'members', value: 40 }, { label: 'events', value: 12 }],
    practices: { journeys: [{ id: 'j1', slug: 'j1', title: 'Breath', summary: 'Six weeks.', adoptCount: 3 }, { id: 'j2', slug: 'j2', title: 'Sleep', summary: 'Four weeks.', adoptCount: 0 }] },
    profile: { email: 'hello@example.com', address: '1 Main St' },
    booking: { enabled: true, href: '/book' },
  },
}
const { JSDOM } = await import('jsdom')
/** The names the editor places: the same rule as namedLayoutElements, every [data-el] whose ancestors up to the root are groups. */
const doc = new JSDOM('<body></body>').window.document
const placed = (html) => {
  doc.body.innerHTML = html
  const roots = [...doc.querySelectorAll('[data-el-root]')]
  // What the grid would place but no name holds: a visible child of the root, or of an opened group, that is neither.
  const loose = roots.flatMap((layoutRoot) => {
    const out = []
    const walk = (node) => { for (const child of node.children) {
      if (child.hasAttribute('data-el')) continue
      if (child.hasAttribute('data-el-group')) { walk(child); continue }
      if (child.getAttribute('aria-hidden') === 'true' || ['SCRIPT', 'STYLE', 'TEMPLATE'].includes(child.tagName)) continue
      out.push(`<${child.tagName.toLowerCase()}${child.className ? ` class="${child.className}"` : ''}>`)
    } }
    walk(layoutRoot)
    return out
  })
  return { loose, roots: roots.length, names: roots.flatMap((layoutRoot) => [...layoutRoot.querySelectorAll('[data-el]')].filter((node) => {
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
    // Each look a block offers (every option of a select or radio field) is drawn once, so a layout variant is held too.
    const looks = [{}, { __live: true }, ...Object.entries(block.fields ?? {}).flatMap(([k, f]) => ((f?.type === 'select' || f?.type === 'radio') && Array.isArray(f.options) ? f.options.map((o) => ({ [k]: o?.value ?? o })) : []))]
    const seen = new Set()
    for (const look of looks) {
      const { __live: live, ...props } = look
      const metadata = live ? LIVE : {}
      const html = renderToStaticMarkup(createElement(block.render, { ...block.defaultProps, ...filled, ...sample, ...props, id: 'x', metadata, puck: { metadata }, now: new Date('2026-12-01T12:00:00Z') }))
      if (!html || seen.has(html)) continue // a block with nothing honest to draw draws nothing; there is nothing to place
      seen.add(html)
      const label = live ? `${type} (live rows)` : Object.keys(look).length ? `${type} (${Object.entries(look).map(([k, v]) => `${k} ${v}`).join('')})` : type
      const { roots, names: named, loose } = placed(html)
      if (loose.length) failures.push(`${label}: ${loose.join(', ')} would move with no name; name it, or mark a pure wrapper data-el-group`)
      if (roots !== 1) failures.push(`${label}: ${roots} layout roots; it needs exactly one`)
      const twice = named.filter((n, i) => named.indexOf(n) !== i)
      if (twice.length) failures.push(`${label}: names ${[...new Set(twice)].join(', ')} more than once, so a placement would land on both`)
    }
  }
}
if (failures.length) {
  console.error(`check:element-names: ${failures.length} block(s) cannot move every element:\n  ${failures.join('\n  ')}`)
  process.exit(1)
}
console.log(`check:element-names: ${blocks} block(s) in ${Object.keys(families).join(', ')} draw one layout root and name their elements once each`)
