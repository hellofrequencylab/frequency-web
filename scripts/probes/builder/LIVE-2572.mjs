// LIVE-2572 (child of LIVE-EDITOR-SHELL): the website editor's dialogs lose their hard band, Pick your look
// keeps its bottom room, and the Theme tab's draft name and caption stop running together.
// Nothing here looks for a rule by name. The two real components (theme-first-pick.tsx, theme-drafts-panel.tsx)
// are RUN under the Frequency design and their markup is laid inside the dialog and rail the shell draws, under
// the sheets the route loads (the editor sheet, the generated kit, the hand-kept sheet beside it). The cascade
// is resolved the way a browser does it: media queries for the viewport, layer, specificity, then order.
// From the result, at 390 and 1440 wide, by day and at night:
//   1. THE BAND. The pastel band across the top of a dialog has no hard lower edge: it is gone, or it is masked
//      by a gradient that ends transparent, and that mask holds no literal colour.
//   2. PICK YOUR LOOK ON A PHONE. The two buttons ride the bottom of the sheet (sticky, on the sheet's bottom
//      edge, on a solid shared surface) so the theme list ends above them, their bottom room reads the safe
//      area, and the sheet's height follows the visible screen.
//   3. PICK YOUR LOOK ON A WIDE SCREEN. The sheet fits itself: it is a column that does not scroll, the grid
//      can shrink, and neither column is a fixed share of the screen under a heading of unknown height.
//   4. THE THEME TAB. In the drafts panel's own markup the caption under a draft's name is a block, on its own
//      line, and the Change theme row in shell.tsx carries the same text class.
// Run: node scripts/probes/builder/LIVE-2572.mjs
import fs from 'node:fs'
import path from 'node:path'
import { registerHooks } from 'node:module'
import { pathToFileURL, fileURLToPath } from 'node:url'
import ts from 'typescript'
import { JSDOM } from 'jsdom'

const bad = []
const root = process.cwd()
const read = (f) => fs.readFileSync(f, 'utf8')
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '')

// ── Run the shipped components (the repo's own code; only `server-only` and style imports are replaced). ──
process.env.NEXT_PUBLIC_SITE_DESIGN = 'frequency'
const exists = (file) => fs.existsSync(file) && fs.statSync(file).isFile()
const sourceFile = (base) => [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')].find(exists)
registerHooks({
  resolve(spec, context, next) {
    if (spec === 'server-only' || /\.css$/.test(spec)) return { url: 'data:text/javascript,', shortCircuit: true }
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
const { createElement } = await import('react')
const { renderToStaticMarkup } = await import('react-dom/server')
const { ThemeFirstPick } = await load('components/sites/editor/theme-first-pick.tsx')
const { ThemeDraftsPanel } = await load('components/sites/editor/theme-drafts-panel.tsx')
const nothing = () => {}
const pickMarkup = renderToStaticMarkup(createElement(ThemeFirstPick, {
  themes: [{ id: 'a', label: 'Bold', description: 'Dark and direct', swatch: {}, on: true }, { id: 'b', label: 'Temple', description: 'Warm plaster', swatch: {}, on: false }],
  onTheme: nothing, accents: [], onAccent: nothing, register: null, onRegister: nothing,
  looks: [{ key: 'corners', label: 'Corners', options: [{ id: 'soft', label: 'Soft', on: true }] }], onLook: nothing,
  kits: [], preview: createElement('div', null, 'canvas'), onOpen: async () => '', onSkip: nothing,
}))
const draftsMarkup = renderToStaticMarkup(createElement(ThemeDraftsPanel, {
  drafts: [{ id: 'd1', label: 'Spring look', theme: 'Midnight' }], activeId: 'd1', liveId: null, editorTheme: () => 'Midnight', error: '',
  onSwitch: nothing, onAdd: nothing, onRename: nothing, onRemove: nothing,
}))

// The frame around them, as components/sites/editor/shell.tsx draws it; each piece is checked against the source.
const shellTsx = read('components/sites/editor/shell.tsx')
for (const [what, re] of [
  ['the dialog as the kit modal', /className=\{className \? `\$\{k\('we-modal'\)\} \$\{className\}` : k\('we-modal'\)\} role="dialog"/],
  ['Pick your look as a dialog with the fp class', /<div className="ov on" onClick=\{closeFirstPick\}><Dialog label="Pick your look" className="fp">/],
  ['the drafts panel at the top of the Theme tab', /const fqThemeTab = <>\s*\{draftsPanel\}/],
  ['the rail body', /<div className="body"/],
]) if (!re.test(shellTsx)) bad.push(`the probe's copy of the editor frame is out of date: shell.tsx no longer draws ${what}`)
const html = (o) => `<!doctype html><html data-design="frequency" class="${o.dark ? 'dark' : ''}"><body>
<div data-editor-root data-kit="editor" data-website-theme="DAWN"><div class="pe" data-lf="0" data-rf="0" data-preview="0">
<aside class="rail"><div class="tabs"></div><div class="body" id="rail-body">${draftsMarkup}</div></aside>
</div>
<div class="ov on"><div class="modal" id="plain" role="dialog"><h2>Start a new page</h2><label class="fld"><span class="l">Page name</span><input class="input in"></label></div></div>
<div class="ov on"><div class="modal fp" id="pick" role="dialog">${pickMarkup}</div></div>
</div></body></html>`

// ── The cascade (the same reading LIVE-2518 uses). ──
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
const RULES = []
let order = 0
for (const [sheet, file] of [['editor', 'components/sites/editor/editor.css'], ['kit', 'app/themes/frequency/kit-editor.css'], ['shell', 'app/themes/frequency/editor-shell.css']]) for (const r of scan(strip(read(file)))) {
  if (r.at.some((a) => /^@(keyframes|container|font-face|supports|property)/.test(a))) continue
  const decls = new Map()
  for (const d of split(r.body, ';')) { const at = d.indexOf(':'); if (at > 0) decls.set(d.slice(0, at).trim(), d.slice(at + 1).trim()) }
  for (const one of split(r.sel)) {
    const pseudo = /::([a-z-]+)$/.exec(one)?.[1] ?? null
    const base = (pseudo ? one.slice(0, -pseudo.length - 2) : one).replace(/:hover/g, '[data-hover]').replace(/:focus(-visible|-within)?/g, '[data-focus]').replace(/:disabled/g, '[disabled]')
    RULES.push({ sheet, base, pseudo, decls, spec: specificity(one), order: order++, layered: r.at.some((a) => a.startsWith('@layer')), media: r.at.filter((a) => a.startsWith('@media')).map((a) => a.slice(6).trim()) })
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
function scene(o) {
  const doc = new JSDOM(html(o)).window.document
  const env = { width: o.width, pointer: o.width < 821 ? 'coarse' : 'fine' }
  const live = RULES.filter((r) => r.media.every((q) => mediaMatches(q, env)))
  // Ask each rule once per scene: one querySelectorAll per rule, kept as a set, instead of
  // el.matches per element per rule, which re-parses every selector once jsdom's cache is full.
  const hitSets = new Map()
  const hits = (r) => { if (!hitSets.has(r)) { let found; try { found = new Set(doc.querySelectorAll(r.base)) } catch { found = new Set() } hitSets.set(r, found) } return hitSets.get(r) }
  /** The winning declaration among `props`. Unlayered beats layered, then specificity, then order. */
  const prop = (el, props, pseudo = null) => {
    let best = null
    const names = [].concat(props)
    for (const r of live) {
      if (r.pseudo !== pseudo) continue
      if (!names.some((name) => r.decls.has(name))) continue
      if (!hits(r).has(el)) continue
      for (const name of names) {
        if (!r.decls.has(name)) continue
        const rank = [r.layered ? 0 : 1, r.spec, r.order]
        if (!best || rank[0] > best.rank[0] || (rank[0] === best.rank[0] && (rank[1] > best.rank[1] || (rank[1] === best.rank[1] && rank[2] > best.rank[2])))) best = { rank, value: r.decls.get(name) }
      }
    }
    return best?.value
  }
  return { doc, prop, $: (q) => doc.querySelector(q) }
}
const px = (v) => { const m = /^(-?[\d.]+)px$/.exec((v ?? '').trim()); return m ? Number(m[1]) : (v ?? '').trim() === '0' ? 0 : null }
const LITERAL = /#[0-9a-f]{3,8}\b|rgba?\(|\b(black|white)\b/i

for (const dark of [false, true]) for (const width of [390, 1440]) {
  const s = scene({ width, dark })
  const where = `at ${width}px ${dark ? 'at night' : 'by day'}`

  // 1. The band.
  for (const id of ['#plain', '#pick']) {
    const modal = s.$(id), name = id === '#plain' ? 'a dialog' : 'Pick your look'
    const content = s.prop(modal, 'content', 'before'), shown = s.prop(modal, 'display', 'before') !== 'none' && content !== undefined && content !== 'none'
    const ground = s.prop(modal, ['background', 'background-image', 'background-color'], 'before')
    if (!shown || !ground || /^(none|transparent)$/.test(ground)) continue // no band, no edge
    const mask = s.prop(modal, 'mask-image', 'before'), webkit = s.prop(modal, '-webkit-mask-image', 'before')
    for (const [label, value] of [['mask-image', mask], ['-webkit-mask-image', webkit]]) {
      if (!value || !/gradient\(/.test(value)) { bad.push(`${where}: ${name} draws the ${s.prop(modal, 'height', 'before')} pastel band with a hard lower edge (no fading ${label}); it crosses the first field under a short heading`); continue }
      const stops = split(value.slice(value.indexOf('(') + 1, value.lastIndexOf(')')))
      if (stops.at(-1).split(/\s+/)[0] !== 'transparent') bad.push(`${where}: ${name}'s band mask does not end transparent (${value}), so the band still stops at a line`)
      if (LITERAL.test(value)) bad.push(`${where}: ${name}'s band mask holds a literal colour (${value})`)
    }
    if (!/var\(--fq-/.test(ground) || LITERAL.test(ground)) bad.push(`${where}: ${name}'s band is not a shared --fq- token (${ground})`)
  }

  // 2 and 3. Pick your look.
  const pick = s.$('#pick'), acts = s.$('#pick .fp-steps .acts'), steps = s.$('#pick .fp-steps'), frame = s.$('#pick .fp-frame'), grid = s.$('#pick .fp-grid')
  if (!acts || !steps || !frame || !grid) { bad.push('theme-first-pick.tsx no longer draws the steps column, its buttons, the grid and the preview frame this probe measures'); continue }
  if (!acts.querySelector('button')) bad.push('theme-first-pick.tsx: the steps column no longer ends in its buttons')
  if (width < 821) {
    const pad = px(s.prop(pick, 'padding-bottom')) ?? px((s.prop(pick, 'padding') ?? '').split(/\s+/)[0])
    const bottom = px(s.prop(acts, 'bottom'))
    if (s.prop(acts, 'position') !== 'sticky') bad.push(`${where}: Pick your look is one long scroll and its buttons scroll with it, so the theme list runs to the sheet's rounded bottom edge`)
    else {
      if (pad === null || bottom === null || bottom + pad !== 0) bad.push(`${where}: the Pick your look buttons stick ${bottom}px from the scroll edge of a sheet padded ${pad}px, so they do not sit on its bottom edge and the list shows under them`)
      const ground = s.prop(acts, ['background', 'background-color']) ?? ''
      if (!/^var\(--fq-surface-[a-z-]+\)$/.test(ground)) bad.push(`${where}: the Pick your look button bar is not a solid shared surface (${ground || 'no ground'}), so the list shows through it`)
      const room = s.prop(acts, 'padding') ?? ''
      if (!/env\(safe-area-inset-bottom/.test(room) && !/env\(safe-area-inset-bottom/.test(s.prop(acts, 'padding-bottom') ?? '')) bad.push(`${where}: the Pick your look button bar's bottom room does not read the safe area (${room})`)
    }
    const max = s.prop(pick, 'max-height') ?? ''
    if (!/dvh/.test(max) || !/env\(safe-area-inset-bottom/.test(max)) bad.push(`${where}: the Pick your look sheet's height (${max}) does not follow the visible screen and the safe area`)
  } else {
    if (s.prop(pick, 'display') !== 'flex' || s.prop(pick, 'flex-direction') !== 'column' || s.prop(pick, 'overflow') !== 'hidden') bad.push(`${where}: the Pick your look sheet does not fit itself (display ${s.prop(pick, 'display')}, overflow ${s.prop(pick, 'overflow')})`)
    for (const [label, el, name] of [['the preview', frame, 'height'], ['the choices', steps, 'max-height']]) {
      const v = s.prop(el, name) ?? ''
      if (/\d(vh|dvh|svh|lvh)\b/.test(v)) bad.push(`${where}: ${label} in Pick your look is a fixed ${v} under a heading of unknown height, so on a short screen it runs past the sheet's bottom room`)
    }
    if (px(s.prop(grid, 'min-height')) !== 0 || px(s.prop(frame, 'min-height')) !== 0) bad.push(`${where}: the Pick your look grid or preview cannot shrink to the sheet (min-height ${s.prop(grid, 'min-height')}, ${s.prop(frame, 'min-height')})`)
  }

  // 4. The Theme tab's draft row, in the panel's own markup.
  const row = [...s.doc.querySelectorAll('#rail-body button')].find((b) => b.textContent.includes('Spring look'))
  const small = row?.querySelector('small')
  if (!row || !small) bad.push('theme-drafts-panel.tsx no longer draws a draft as a row with its theme as small print')
  else if (s.prop(small, 'display') !== 'block') bad.push(`${where}: in the Theme tab the draft name and its caption run together on one line ("${row.textContent}"): the caption is ${s.prop(small, 'display') ?? 'inline'}, not a block`)
}
// The same row shape beside it in the Theme tab.
if (!/setModal\('theme'\)\}><span className=\{FQ_EDITOR \? 't' : undefined\}>Change theme<small>/.test(shellTsx)) bad.push('shell.tsx: the Change theme row in the Theme tab does not carry the kit text class, so its caption runs into its name')

if (bad.length) { console.error([...new Set(bad)].join('\n')); process.exit(1) }
console.log('LIVE-2572: ok')
