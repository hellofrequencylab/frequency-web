// LIVE-2573 (child of LIVE-EDITOR-SHELL): the website editor's chrome on the sheets its route really loads.
// A signed-in pass on /admin/editor found faults no harness had drawn. So this probe takes nothing on trust:
//   A. THE SHEETS. It walks the import graph from the route itself (the root layout, the hosted site layout and
//      app/hosted/[host]/admin/[view]/page.tsx), depth first in import order, and resolves the cascade over the
//      stylesheets that walk finds and no others. A sheet the route does not import cannot make a check pass.
//   B. THE MARKUP. The real section inspector is mounted under the Frequency design with a text, a long text and
//      a dropdown field, once at rest and once with a field being edited on the canvas. The fields shell.tsx draws
//      itself (the comment and reply boxes, Page settings' name, Search and sharing, the Site tab) are the real
//      Input and Textarea run with the props shell.tsx gives them, inside its wrappers; the Layers heading is
//      copied as the source has it. Each piece of shell.tsx this leans on is checked against the source.
// From the resolved cascade, at 390 and 1440 wide, by day and at night:
//   1. every dropdown's chevron is a small fixed square, placed over its field, and lets the click through;
//   2. every text field in the rail panels and the inspector is one well: the same solid shared surface and
//      the same hairline, from an unlayered rule (so no utility class or kit rule can undo it), tokens only;
//   3. the Layers heading keeps "+ Add" on one line and truncates the page name;
//   4. the row of the field being edited has room of its own, and its highlight is a ring, not a side bar.
// Run: node scripts/probes/builder/LIVE-2573.mjs
import fs from 'node:fs'
import path from 'node:path'
import { registerHooks } from 'node:module'
import { pathToFileURL, fileURLToPath } from 'node:url'
import ts from 'typescript'
import { JSDOM } from 'jsdom'

const bad = []
const root = process.cwd()
const read = (f) => fs.readFileSync(f, 'utf8')
const exists = (file) => fs.existsSync(file) && fs.statSync(file).isFile()
const sourceFile = (base) => [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts'), path.join(base, 'index.tsx')].find(exists)

// ── A. The sheets the route imports. ──
const ROUTE = ['app/layout.tsx', 'app/hosted/[host]/layout.tsx', 'app/hosted/[host]/admin/[view]/page.tsx']
function routeSheets() {
  const seen = new Set(), out = []
  const walk = (file) => {
    if (seen.has(file)) return
    seen.add(file)
    if (file.endsWith('.css')) { out.push(path.relative(root, file)); return }
    if (!/\.tsx?$/.test(file)) return
    const src = read(file).replace(/^\s*\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')
    for (const m of src.matchAll(/(?:^|\n)\s*(?:import|export)\s+(type\s+)?(?:[^'";]*?from\s+)?['"]([^'"\n]+)['"]|import\(\s*['"]([^'"\n]+)['"]\s*\)/g)) {
      if (m[1]) continue
      const spec = m[2] ?? m[3]
      const base = spec.startsWith('@/') ? path.join(root, spec.slice(2)) : spec.startsWith('.') ? path.resolve(path.dirname(file), spec) : null
      const next = base && sourceFile(base)
      if (next) walk(next)
    }
  }
  for (const entry of ROUTE) { if (!exists(path.join(root, entry))) bad.push(`the route file ${entry} is gone: this probe no longer knows which sheets the editor loads`); else walk(path.join(root, entry)) }
  return out.filter((f) => !f.endsWith('.module.css')) // CSS modules hash their class names: they cannot land on the chrome
}
const SHEETS = routeSheets()
for (const need of ['app/globals.css', 'components/sites/editor/editor.css', 'app/themes/frequency/kit-editor.css', 'app/themes/frequency/editor-shell.css']) if (!SHEETS.includes(need)) bad.push(`the walk from the route did not reach ${need}; found: ${SHEETS.join(', ')}`)

// ── B. The markup. The real inspector is mounted (its field form draws the dropdown, the fields and the row being
//    edited); the fields shell.tsx draws itself are the real Input and Textarea, run with the props shell.tsx gives
//    them, inside its wrappers. Each piece of shell.tsx this leans on is checked against the source first. ──
process.env.NEXT_PUBLIC_SITE_DESIGN = 'frequency'
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'https://site.example/admin/editor', pretendToBeVisual: true })
const w = dom.window
for (const k of ['window', 'document', 'HTMLElement', 'Element', 'Node', 'MutationObserver', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'CustomEvent', 'Event', 'HTMLInputElement', 'HTMLTextAreaElement', 'HTMLSelectElement', 'HTMLIFrameElement']) { try { if (!(k in globalThis)) Object.defineProperty(globalThis, k, { value: w[k], configurable: true, writable: true }) } catch { /* a read-only global Node already has */ } }
Object.defineProperty(globalThis, 'navigator', { value: w.navigator, configurable: true })
globalThis.IS_REACT_ACT_ENVIRONMENT = true
globalThis.CSS ??= { escape: (v) => String(v).replace(/[^\w-]/g, '\\$&') }
w.matchMedia = globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} })
w.Element.prototype.scrollIntoView = () => {}
registerHooks({
  resolve(spec, context, next) {
    if (spec === 'server-only' || /\.css$/.test(spec)) return { url: 'data:text/javascript,', shortCircuit: true }
    const from = context.parentURL?.startsWith('file:') ? path.dirname(fileURLToPath(context.parentURL)) : root
    const base = spec.startsWith('@/') ? path.join(root, spec.slice(2)) : spec.startsWith('.') ? path.resolve(from, spec) : null
    const file = base && !base.includes(`${path.sep}node_modules${path.sep}`) ? sourceFile(base) : null
    if (file) return { url: pathToFileURL(file).href, shortCircuit: true }
    if (/^next\/[a-z-]+$/.test(spec) && !context.parentURL?.includes('/node_modules/')) return next(`${spec}.js`, context)
    return next(spec, context)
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
const { createElement: h, act } = await import('react')
const { createRoot } = await import('react-dom/client')
const { renderToStaticMarkup } = await import('react-dom/server')
const { WebsiteInspector } = await load('components/sites/editor/inspector.tsx')
const { Input, Textarea } = await load('components/ui/field.tsx')

const shellTsx = read('components/sites/editor/shell.tsx')
for (const [what, re] of [
  ['the inspector as aside.insp around div.fields', /<aside className="insp" aria-label="Inspector"[\s\S]*?className="fields">\{inspectorBody\}/],
  ['the rail panel as div.body', /<aside className="rail"[\s\S]*?<div className="body" role="tabpanel"/],
  ['the section inspector inside the inspector body', /\{panel === 'inspect' && \(selected \? <WebsiteInspector /],
  ['the comment box as a seamless Textarea in a field label', /<label className=\{k\('we-field'\)\}>Comment<Textarea variant="seamless" /],
  ['the reply box as a seamless Textarea in a field label', /<label className=\{k\('we-field'\)\}>Reply to \{c\.author\}<Textarea variant="seamless" /],
  ['the page name as a seamless Input in a field label', /<label className=\{k\('we-field'\)\}>Page name<Input variant="seamless" /],
  ['the search title and description as .in fields in the inspector', /<Input id=\{`\$\{uid\}-title`\} className="in"[\s\S]*?<Textarea id=\{`\$\{uid\}-description`\} className="in"/],
  ['the Site tab title, description and address as .in fields', /<Input id=\{`\$\{uid\}-site-title`\} className="in"[\s\S]*?<Textarea id=\{`\$\{uid\}-site-description`\} className="in"[\s\S]*?<Input className="in" readOnly aria-label="Website address"/],
  ['the Layers heading with + Add', /<div className="cap">(<span>)?Page · \{page\.label\}(<\/span>)?<button type="button" onClick=\{\(\) => insert\(page\.doc\.content\.length\)\}>\+ Add<\/button><\/div>/],
]) if (!re.test(shellTsx)) bad.push(`the probe's copy of the editor is out of date: shell.tsx no longer draws ${what}`)
// The Layers heading exactly as the source has it: the page name as bare text, or in an element of its own.
const capName = /<div className="cap"><span>Page · \{page\.label\}<\/span>/.test(shellTsx) ? '<span>Page · A page with a long name that will not fit</span>' : 'Page · A page with a long name that will not fit'

const config = { components: { Cards: { label: 'Cards', fields: { title: { type: 'text', label: 'Title' }, body: { type: 'textarea', label: 'Body' }, layout: { type: 'select', label: 'Layout', options: [{ label: 'Grid', value: 'grid' }, { label: 'List', value: 'list' }] } }, render: () => null } } }
const block = { type: 'Cards', props: { id: 'cards', title: 'Hello', body: 'Words', layout: 'grid' } }
const inspector = async (focus) => {
  const node = w.document.createElement('div'); w.document.body.append(node)
  const mounted = createRoot(node)
  let html = ''
  try {
    await act(async () => mounted.render(h(WebsiteInspector, { config, block, doc: { root: {}, content: [block] }, device: 'desktop', part: 'content', focus, onChange() {}, onDisplay() {} })))
    html = node.innerHTML
  } catch (error) { bad.push(`could not mount the section inspector: ${String(error?.message ?? error).slice(0, 200)}`) }
  await act(async () => mounted.unmount()); node.remove()
  return html
}
const quiet = console.error
console.error = () => {}
const plain = await inspector(null), edited = await inspector({ field: 'title', path: [] })
console.error = quiet
const field = (label, control) => `<label class="fld">${label}${renderToStaticMarkup(control)}</label>`
const fld = (label, control) => `<div class="fld"><label>${label} <em>0 / 60</em></label>${renderToStaticMarkup(control)}</div>`
const frame = (rail, insp) => `<div data-editor-root data-kit="editor" data-website-theme="NewWorld"><div class="pe" data-lf="0" data-rf="0" data-preview="0"><aside class="rail"><div class="tabs"></div><div class="body">${rail}</div></aside><aside class="insp"><div class="fields">${insp}</div></aside></div></div>`
const MARKUP = {
  content: frame('', plain),
  lit: frame('', edited),
  notes: frame('', `<article class="cmt-card">${field('Reply to Audrey', h(Textarea, { variant: 'seamless', value: '', onChange() {} }))}</article>${field('Comment', h(Textarea, { variant: 'seamless', value: '', onChange() {} }))}`),
  'page settings': frame('', field('Page name', h(Input, { variant: 'seamless', defaultValue: 'Home' }))),
  'search and sharing': frame('', fld('Page title', h(Input, { className: 'in', value: '', onChange() {} })) + fld('Description', h(Textarea, { className: 'in', value: '', onChange() {} }))),
  'the Site tab': frame(fld('Page title', h(Input, { className: 'in', value: '', onChange() {} })) + fld('Description', h(Textarea, { className: 'in', value: '', onChange() {} })) + `<div class="fld">${renderToStaticMarkup(h(Input, { className: 'in', readOnly: true, 'aria-label': 'Website address', value: 'site.example' }))}</div>`, plain),
  layers: frame(`<div class="cap">${capName}<button type="button">+ Add</button></div>`, plain),
}

// ── The cascade (the same reading LIVE-2518 uses), over the route's sheets. ──
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '')
function scan(src) {
  const out = [], stack = []
  let buf = ''
  for (const ch of src) {
    if (ch === '{') { const pre = buf.trim(); buf = ''; stack.push(pre.startsWith('@') ? pre : { sel: pre }) }
    else if (ch === '}') { const top = stack.pop(); if (top && typeof top === 'object') out.push({ sel: top.sel, body: buf, at: stack.filter((s) => typeof s === 'string') }); buf = '' }
    else buf += ch
  }
  return out
}
function split(value, sep = ',') {
  const out = []
  let depth = 0, at = 0
  for (let i = 0; i < value.length; i++) {
    const c = value[i]
    if (c === '(' || c === '[') depth++
    else if (c === ')' || c === ']') depth--
    else if (c === sep && !depth) { out.push(value.slice(at, i)); at = i + 1 }
  }
  out.push(value.slice(at))
  return out.map((s) => s.trim())
}
function specificity(sel) {
  let a = 0, b = 0, c = 0
  let s = sel.replace(/::[a-z-]+/g, () => { c++; return '' })
  for (;;) {
    const m = /:(is|not|has|where)\(/.exec(s)
    if (!m) break
    let depth = 1, i = m.index + m[0].length
    for (; i < s.length && depth; i++) { if (s[i] === '(') depth++; else if (s[i] === ')') depth-- }
    const inner = s.slice(m.index + m[0].length, i - 1)
    if (m[1] !== 'where') { const top = Math.max(...split(inner).map(specificity)); a += Math.floor(top / 10000); b += Math.floor(top / 100) % 100; c += top % 100 }
    s = s.slice(0, m.index) + s.slice(i)
  }
  a += (s.match(/#[\w-]+/g) ?? []).length
  s = s.replace(/\[[^\]]*\]/g, () => { b++; return '' })
  b += (s.match(/\.[\w-]+/g) ?? []).length + (s.match(/:[a-z-]+/g) ?? []).length
  c += (s.replace(/[.:#][\w-]+/g, '').match(/(^|[\s>+~])[a-z][\w-]*/gi) ?? []).length
  return a * 10000 + b * 100 + c
}
const READ = new Set(['display', 'width', 'height', 'position', 'pointer-events', 'color', 'background', 'background-color', 'box-shadow', 'border-radius', 'white-space', 'text-overflow', 'overflow', 'min-width', 'padding-inline', 'padding-left', 'padding'])
const RULES = []
let order = 0
for (const file of SHEETS) for (const r of scan(strip(read(file)))) {
  if (r.at.some((a) => /^@(keyframes|container|font-face|supports|property|theme|utility|custom-variant|source|plugin)/.test(a))) continue
  const decls = new Map()
  for (const d of split(r.body, ';')) { const at = d.indexOf(':'); if (at > 0) decls.set(d.slice(0, at).trim(), d.slice(at + 1).trim()) }
  for (const one of split(r.sel)) {
    if (!one || one.startsWith('@')) continue
    const pseudo = /::([a-z-]+)$/.exec(one)?.[1] ?? null
    if (/:(hover|focus|active|disabled|checked|placeholder-shown)/.test(one)) continue // a resting field
    if (![...decls.keys()].some((name) => READ.has(name))) continue // declares nothing this probe reads
    RULES.push({ file, night: one.includes('.dark'), base: pseudo ? one.slice(0, -pseudo.length - 2) : one, pseudo, decls, spec: specificity(one), order: order++, layered: r.at.some((a) => a.startsWith('@layer')), media: r.at.filter((a) => a.startsWith('@media')).map((a) => a.slice(6).trim()) })
  }
}
function mediaMatches(query, env) {
  return split(query).some((q) => q.split(/\s+and\s+/).every((part) => {
    let m
    if ((m = /^\(max-width:\s*([\d.]+)px\)$/.exec(part))) return env.width <= Number(m[1])
    if ((m = /^\(min-width:\s*([\d.]+)px\)$/.exec(part))) return env.width >= Number(m[1])
    if ((m = /^\(pointer:\s*(coarse|fine)\)$/.exec(part))) return env.pointer === m[1]
    return false
  }))
}
// One document holds every scene, so each selector is compiled once; night is the root's class.
const DOC = new JSDOM(`<!doctype html><html data-design="frequency"><body>${Object.entries(MARKUP).map(([name, html]) => `<div data-scene="${name}">${html}</div>`).join('')}</body></html>`).window.document
const MATCHED = new Map()
// One query per rule and register, not one question per element per rule: jsdom keeps 1 MB of parsed selectors per
// document, and past that every el.matches() re-parses its selector, which is what made LIVE-2518's probe slow.
const HITS = { day: new Map(), night: new Map() }
function hits(r, key, el) {
  if (!DOC.contains(el)) { try { return el.matches(r.base) } catch { return false } }
  if (!HITS[key].has(r)) { let found; try { found = new Set(DOC.querySelectorAll(r.base)) } catch { found = new Set() } HITS[key].set(r, found) }
  return HITS[key].get(r).has(el)
}
function scene(name, o) {
  DOC.documentElement.className = o.dark ? 'dark' : ''
  const env = { width: o.width, pointer: o.width < 821 ? 'coarse' : 'fine' }
  const doc = DOC.querySelector(`[data-scene="${name}"]`) ?? DOC.createElement('div')
  const matched = (el) => {
    const key = o.dark ? 'night' : 'day'
    if (!MATCHED.has(el)) MATCHED.set(el, {})
    const mine = MATCHED.get(el)
    // Only a rule that names the night class can match differently at night.
    if (!mine[key]) mine[key] = RULES.filter((r) => { if (key === 'night' && mine.day && !r.night) return mine.day.includes(r); return hits(r, key, el) })
    return mine[key]
  }
  /** The winning declaration among `props`, with where it came from. Unlayered beats layered, then specificity, then order. */
  const win = (el, props, pseudo = null) => {
    let best = null
    for (const r of matched(el)) {
      if (r.pseudo !== pseudo || !r.media.every((q) => mediaMatches(q, env))) continue
      for (const prop of [].concat(props)) {
        if (!r.decls.has(prop)) continue
        const rank = [r.layered ? 0 : 1, r.spec, r.order]
        if (!best || rank[0] > best.rank[0] || (rank[0] === best.rank[0] && (rank[1] > best.rank[1] || (rank[1] === best.rank[1] && rank[2] > best.rank[2])))) best = { rank, value: r.decls.get(prop), layered: r.layered, file: r.file }
      }
    }
    return best
  }
  return { doc, win, prop: (el, props, pseudo) => win(el, props, pseudo)?.value }
}
const px = (v) => { const m = /^(-?[\d.]+)px$/.exec((v ?? '').trim()); return m ? Number(m[1]) : null }
const LITERAL = /#[0-9a-f]{3,8}\b|rgba?\(/i
const TEXT_FIELD = 'input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]):not([type=file]):not([type=hidden]),textarea,select'

if (!bad.length) for (const dark of [false, true]) for (const width of [390, 1440]) {
  const where = `at ${width}px ${dark ? 'at night' : 'by day'}`

  // 1. The dropdown chevron.
  {
    const s = scene('content', { width, dark })
    const chevrons = [...s.doc.querySelectorAll('.insp .mu-select > svg')].filter((svg) => s.prop(svg, 'display') !== 'none' && !/contents/.test(svg.parentElement.className))
    if (!chevrons.length) bad.push('the inspector no longer draws a dropdown field with the shared Select chevron this probe measures')
    for (const svg of chevrons) {
      const wpx = px(s.prop(svg, 'width')), hpx = px(s.prop(svg, 'height'))
      if (wpx === null || hpx === null || wpx > 24 || hpx > 24) bad.push(`${where}: a dropdown's chevron in the inspector has no size of its own (width ${s.prop(svg, 'width') ?? 'unset'}), so it draws as wide as the inspector`)
      if (s.prop(svg, 'position') !== 'absolute') bad.push(`${where}: a dropdown's chevron is not placed over its field (position ${s.prop(svg, 'position') ?? 'static'}), so it sits under it as a block`)
      if (s.prop(svg, 'pointer-events') !== 'none') bad.push(`${where}: a dropdown's chevron takes the click meant for its field`)
      if (s.prop(svg.parentElement, 'position') !== 'relative') bad.push(`${where}: a dropdown's wrapper is not the chevron's anchor`)
      const ink = s.prop(svg, 'color') ?? ''
      if (ink && (LITERAL.test(ink) || !/^var\(--fq-/.test(ink))) bad.push(`${where}: the chevron's colour is not a shared --fq- token (${ink})`)
    }
  }

  // 2. One well.
  const wells = new Map()
  for (const name of ['content', 'notes', 'page settings', 'search and sharing', 'the Site tab']) {
    const s = scene(name, { width, dark })
    const fields = [...s.doc.querySelectorAll('.rail .body, .insp')].flatMap((panel) => [...panel.querySelectorAll(TEXT_FIELD)]).filter((f) => !f.closest('.search'))
    if (!fields.length) { bad.push(`${name}: no text field found to measure`); continue }
    for (const f of fields) {
      const label = `${f.tagName.toLowerCase()} "${(f.closest('label,.fld,[data-field]')?.textContent ?? f.getAttribute('aria-label') ?? '').trim().slice(0, 28)}" in ${name}`
      const ground = s.win(f, ['background', 'background-color']), edge = s.win(f, 'box-shadow')
      if (!ground || /^(none|transparent)$/.test(ground.value)) { bad.push(`${where}: the ${label} has no ground: an invisible well`); continue }
      if (ground.layered) bad.push(`${where}: the ${label} takes its ground (${ground.value}) from a layered rule, which any utility class on the field (a seamless field's transparent ground) undoes`)
      if (!/^var\(--fq-surface-[a-z-]+\)$/.test(ground.value)) bad.push(`${where}: the ${label} is not a solid shared surface (${ground.value})`)
      if (!edge || edge.layered || !/inset 0 0 0 1px var\(--fq-border-/.test(edge.value)) bad.push(`${where}: the ${label} has no hairline of its own (${edge?.value ?? 'none'}${edge?.layered ? ', layered' : ''})`)
      wells.set(`${ground.value} | ${edge?.value} | ${s.prop(f, 'border-radius')}`, label)
    }
  }
  if (wells.size > 1) bad.push(`${where}: text fields in the editor wear ${wells.size} different wells: ${[...wells].map(([look, label]) => `${label} is ${look}`).join('; ')}`)

  // 3. The Layers heading.
  {
    const s = scene('layers', { width, dark })
    const cap = [...s.doc.querySelectorAll('.rail .cap')].find((c) => /^Page ·/.test(c.textContent))
    const add = cap?.querySelector('button'), name = cap?.querySelector('span')
    if (!cap || !add) bad.push('the Layers tab no longer draws its "Page · name" heading with + Add')
    else {
      if (s.prop(add, 'white-space') !== 'nowrap') bad.push(`${where}: "+ Add" in the Layers heading may wrap: with a long page name it breaks onto two lines`)
      if (!name) bad.push(`${where}: the page name in the Layers heading is bare text beside "+ Add", so it cannot truncate and wraps the heading`)
      else if (s.prop(name, 'text-overflow') !== 'ellipsis' || s.prop(name, 'overflow') !== 'hidden' || s.prop(name, 'white-space') !== 'nowrap' || px(s.prop(name, 'min-width')) !== 0 && s.prop(name, 'min-width') !== '0') bad.push(`${where}: a long page name in the Layers heading does not truncate`)
    }
  }

  // 4. The field being edited on the canvas.
  {
    const s = scene('lit', { width, dark })
    const box = s.doc.querySelector('.we-inspector[data-lit]')
    const row = box?.querySelector(`[data-field="${box.getAttribute('data-lit')}"]`)
    const rule = box?.querySelector('style')?.textContent ?? ''
    if (!row || !rule) bad.push('the inspector no longer marks the field being edited on the canvas')
    else {
      const room = s.prop(row, ['padding-inline', 'padding-left', 'padding']) ?? ''
      if (!/var\(--fq-space-\d+\)|[1-9]\d*px/.test(room)) bad.push(`${where}: the row of the field being edited has no room of its own (${room || 'no padding'}), so its highlight sits flush on the label and the field`)
      if (/inset\s+\d+px\s+0\s+0\s+(?!0)/.test(rule.replace(/inset 0 0 0 /g, ''))) bad.push(`${where}: the edited field's highlight is a side bar that curls round the row's corners (${rule})`)
      if (!/box-shadow:inset 0 0 0 1px /.test(rule)) bad.push(`${where}: the edited field's highlight is not a hairline ring (${rule})`)
      if (LITERAL.test(rule)) bad.push(`${where}: the edited field's highlight holds a literal colour`)
    }
  }
}

if (bad.length) { console.error([...new Set(bad)].join('\n')); process.exit(1) }
console.log(`LIVE-2573: ok (${SHEETS.length} sheets from the route)`)
process.exit(0)
