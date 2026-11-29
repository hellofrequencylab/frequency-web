// BLD-214A (child of BLD-214): the New World Kit Overview acceptance screen, built to the owner's Claude Design handoff.
// This probe runs the shipped page (app/(main)/admin/appearance/kit-overview/page.tsx) in both registers and both kit
// states and reads what a staff member would get. Stood in, to keep this probe to a couple of seconds: the staff guard;
// the block registry (lib/page-editor/config, about three seconds to load), whose output never reaches the server markup
// anyway, since a website section is mounted inside its frame in the browser (what each frame is given is read from the
// pure model instead); the skin sheet module (only its name is read); and the admin page shell (the content is read, and
// the source is checked for the Admin template). The markup is React's own static output (well formed, every attribute
// double quoted), so it is read with the small reader below instead of a browser document.
//   1. twelve rows, in the screen's order, each one a row of the live function list (lib/sites/new-world-functions.ts);
//   2. a kit with every function on draws all twelve with a website frame, a Spotlight door and a Space tab;
//   3. a kit with functions off keeps those rows, dimmed, with the reason and no frame, door, tab or email: the off set
//      is the kit's own (its Home has no section for the function), never a drawn list;
//   4. the website section each frame is given is one of the function's own block types, from the kit's own pages, with no
//      unfilled slot token, and the matrix draws it through the real block renderer;
//   5. the register reaches every themed surface (the site root, the door, the email) and nothing else;
//   6. the page is staff only and Theme Studio links to it;
//   7. theme fence: the website sheet is printed inert on the staff page and the new files hold no literal colour.
// Run: node scripts/probes/builder/BLD-214A.mjs
import fs from 'node:fs'
import path from 'node:path'
import { registerHooks } from 'node:module'
import { pathToFileURL, fileURLToPath } from 'node:url'
import ts from 'typescript'

const bad = []
const root = process.cwd()
const exists = (file) => fs.existsSync(file) && fs.statSync(file).isFile()
const sourceFile = (base) => [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts'), path.join(base, 'index.tsx')].find(exists)
const PAGE = 'app/(main)/admin/appearance/kit-overview/page.tsx'
const NEW = [PAGE, 'components/admin/theme-studio/kit-overview.tsx', 'components/admin/theme-studio/kit-overview-frame.tsx', 'lib/theme/new-world-kit-overview.ts']
for (const f of NEW) if (!exists(path.join(root, f))) bad.push(`${f} does not exist`)
if (bad.length) { console.error(`BLD-214A FAIL\n- ${bad.join('\n- ')}`); process.exit(1) }

let guarded = 0
const GUARD = `data:text/javascript,export const requireAdmin = async (role) => { globalThis.__kitOverviewGuard?.(role); return {} }`
const FONT = `data:text/javascript,export default (o) => ({ variable: 'font-' + String(o.variable).slice(2), className: '' })`
const CONFIG = 'data:text/javascript,export const config = { components: {} }'
// Every website skin's sheet in one module: only its name is needed here, the sheet's own tests hold its content.
const SKIN = 'data:text/javascript,export const siteSkinCss = (theme) => `/* site skin: ${theme} */`'
// The page shell kit (every template in one index, some 200 modules): the page's own content is what is read here.
const SHELL = 'data:text/javascript,export const AdminTemplate = (p) => [p.description, p.children]; export const AdminSection = (p) => p.children'
const RENDER = 'data:text/javascript,export const BlockRender = () => null'
globalThis.__kitOverviewGuard = (role) => { if (role === 'janitor') guarded++ }
registerHooks({
  resolve(spec, context, next) {
    if (spec === 'server-only' || /\.css$/.test(spec)) return { url: 'data:text/javascript,', shortCircuit: true }
    if (spec === '@/lib/admin/guard') return { url: GUARD, shortCircuit: true }
    if (spec === 'next/font/local') return { url: FONT, shortCircuit: true }
    if (spec === '@/lib/page-editor/config') return { url: CONFIG, shortCircuit: true }
    if (spec === '@/lib/page-editor/block-render') return { url: RENDER, shortCircuit: true }
    if (spec === '@/components/sites/site-skin-css') return { url: SKIN, shortCircuit: true }
    if (spec === '@/components/templates') return { url: SHELL, shortCircuit: true }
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
const { renderToStaticMarkup } = await import('react-dom/server')
const { default: Page } = await load(PAGE)
const { NEW_WORLD_FUNCTIONS, newWorldSectionFunction } = await load('lib/sites/new-world-functions.ts')
const { newWorldKit } = await load('lib/sites/kits/new-world-variants.ts')
const { KIT_OVERVIEW_FUNCTIONS, kitOverviewPresets, newWorldKitOverview: build } = await load('lib/theme/new-world-kit-overview.ts')
const built = new Map()
const newWorldKitOverview = (kit, register) => { const key = `${kit}/${register}`; if (!built.has(key)) built.set(key, build(kit, register)); return built.get(key) }

// 1. Twelve rows, every one in the live list.
const live = new Map(NEW_WORLD_FUNCTIONS.map((f) => [f.id, f]))
if (KIT_OVERVIEW_FUNCTIONS.length !== 12) bad.push(`the screen draws ${KIT_OVERVIEW_FUNCTIONS.length} functions, not twelve`)
for (const id of KIT_OVERVIEW_FUNCTIONS) if (!live.has(id)) bad.push(`row ${id} is not in the live function list`)

const presets = kitOverviewPresets()
if (!presets.allOn) bad.push('no live kit has all twelve functions on')
if (!presets.someOff) bad.push('no live kit has a function off')

const quiet = console.error
console.error = () => {}
// A reader for React's static markup: elements, double-quoted attributes (names lower-cased, as a browser reads them),
// text, and a descendant selector over tag, .class, [attr] and [attr="value"].
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr'])
const ENTITY = { amp: '&', lt: '<', gt: '>', quot: '"', '#x27': "'", '#39': "'" }
const plain = (s) => s.replace(/&(amp|lt|gt|quot|#x27|#39);/g, (m, k) => ENTITY[k])
class El {
  constructor(tag, attrs) { this.tag = tag; this.attrs = attrs; this.kids = [] }
  getAttribute(name) { return this.attrs[name] ?? null }
  get className() { return this.attrs.class ?? '' }
  get textContent() { return this.kids.map((k) => (typeof k === 'string' ? k : k.textContent)).join('') }
  *under() { for (const k of this.kids) if (typeof k !== 'string') { yield k; yield* k.under() } }
  is(part) {
    const [, tag, rest] = /^([a-z0-9]*)(.*)$/.exec(part)
    if (tag && this.tag !== tag) return false
    for (const [, cls, attr, , value] of rest.matchAll(/\.([\w-]+)|\[([\w-]+)(="([^"]*)")?\]/g)) {
      if (cls && !this.className.split(/\s+/).includes(cls)) return false
      if (attr && (!(attr in this.attrs) || (value !== undefined && this.attrs[attr] !== value))) return false
    }
    return true
  }
  querySelectorAll(selector) {
    let found = [this]
    for (const part of selector.split(' ')) found = [...new Set(found.flatMap((n) => [...n.under()].filter((k) => k.is(part))))]
    return found
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null }
}
function read(html) {
  const top = new El('#document', {})
  const open = [top]
  const token = /<!--[\s\S]*?-->|<\/([\w-]+)>|<([\w-]+)((?:\s+[^\s=>/]+(?:="[^"]*")?)*)\s*(\/?)>|[^<]+/g
  for (let m; (m = token.exec(html)); ) {
    const at = open[open.length - 1]
    if (m[1]) { if (open.length < 2 || at.tag !== m[1]) throw new Error(`markup closes ${m[1]} inside ${at.tag}`); open.pop() }
    else if (m[2]) {
      const el = new El(m[2], Object.fromEntries([...m[3].matchAll(/([^\s=]+)(?:="([^"]*)")?/g)].map((a) => [a[1].toLowerCase(), plain(a[2] ?? '')])))
      at.kids.push(el)
      if (m[2] === 'style' || m[2] === 'script') {
        const end = html.indexOf(`</${m[2]}>`, token.lastIndex)
        el.kids.push(html.slice(token.lastIndex, end))
        token.lastIndex = end + m[2].length + 3
      } else if (!m[4] && !VOID.has(m[2])) open.push(el)
    } else if (!m[0].startsWith('<!--')) at.kids.push(plain(m[0]))
  }
  if (open.length !== 1) throw new Error(`markup leaves ${open[open.length - 1].tag} open`)
  return top
}
async function draw(kit, register) {
  return read(renderToStaticMarkup(await Page({ searchParams: Promise.resolve({ kit, register }) })))
}

for (const register of ['night', 'day']) {
  for (const [state, kit] of [['every function on', presets.allOn], ['functions off', presets.someOff]]) {
    if (!kit) continue
    const at = `${kit}, ${register}`
    const doc = await draw(kit, register)
    const rows = [...doc.querySelectorAll('[data-kit-row]')]
    if (rows.map((r) => r.getAttribute('data-kit-row')).join() !== KIT_OVERVIEW_FUNCTIONS.join()) bad.push(`${at}: the rows are ${rows.map((r) => r.getAttribute('data-kit-row')).join()}`)
    // The kit's own answer: a function is on when its Home keeps a section for it.
    const home = new Set(newWorldKit(kit).pages.find((p) => p.slug === 'home').blocks.map((b) => newWorldSectionFunction(b.type)).filter(Boolean))
    const off = KIT_OVERVIEW_FUNCTIONS.filter((id) => !home.has(id))
    if (state === 'every function on' && off.length) bad.push(`${at}: the every-on kit has ${off.join()} off`)
    if (state === 'functions off' && !off.length) bad.push(`${at}: the functions-off kit has nothing off`)
    for (const row of rows) {
      const id = row.getAttribute('data-kit-row')
      const f = live.get(id)
      const text = row.textContent
      if (!text.includes(f.label) || !text.includes(f.why)) bad.push(`${at}: row ${id} does not show the live label and why`)
      const frames = row.querySelectorAll('iframe').length
      const surfaces = row.querySelectorAll('[data-kit-surface]').length
      if (off.includes(id)) {
        if (row.getAttribute('data-on') !== 'false') bad.push(`${at}: ${id} is off in the kit but the row is drawn as on`)
        if (frames || surfaces) bad.push(`${at}: the off row ${id} still draws ${frames} frame(s) and ${surfaces} surface(s)`)
        const panel = row.querySelector('[data-kit-off]')
        if (!panel || !/Off in /.test(panel.textContent) || !/No section, door, tab or email is drawn\./.test(panel.textContent)) bad.push(`${at}: the off row ${id} has no reason panel`)
        const why = newWorldKitOverview(kit, register).rows.find((x) => x.id === id)?.reason
        if (!why || why.length < 12 || !panel?.textContent.includes(why)) bad.push(`${at}: the off row ${id} gives no reason`)
        if (!/opacity-|text-muted/.test(row.querySelector('[data-kit-why]')?.className ?? '')) bad.push(`${at}: the off row ${id} is not dimmed`)
      } else {
        if (row.getAttribute('data-on') !== 'true') bad.push(`${at}: ${id} is on in the kit but the row is drawn as off`)
        if (row.querySelector('[data-kit-off]')) bad.push(`${at}: the on row ${id} shows an off panel`)
        const site = row.querySelector('[data-kit-surface="website"] iframe')
        if (!site) bad.push(`${at}: the on row ${id} has no website frame`)
        const door = row.querySelector('[data-kit-surface="door"] [data-house-theme="new-world"]')
        if (!door || !door.querySelector('a.nws-door')) bad.push(`${at}: the on row ${id} has no Spotlight door`)
        else if (door.getAttribute('data-th') !== register) bad.push(`${at}: the ${id} door wears ${door.getAttribute('data-th')}`)
        if (row.querySelector('[data-kit-tab]')?.textContent !== f.space) bad.push(`${at}: the ${id} Space tab is not "${f.space}"`)
        const mail = row.querySelector('[data-kit-surface="email"]')
        if (f.email && !mail?.querySelector('iframe')) bad.push(`${at}: ${id} sends the ${f.email} email but no email is drawn`)
        if (!f.email && (mail?.querySelector('iframe') || !/No email/.test(mail?.textContent ?? ''))) bad.push(`${at}: ${id} sends no email but the row does not say so`)
      }
    }
    // 4 and 5. What each frame holds: the kit's real section, in the register, with no unfilled slot.
    const overview = newWorldKitOverview(kit, register)
    for (const r of overview.rows.filter((x) => x.on)) {
      if (!r.block) { bad.push(`${at}: ${r.id} is on but no page of the kit carries its section`); continue }
      if (!live.get(r.id).site.includes(r.block.type)) bad.push(`${at}: ${r.id} draws ${r.block.type}, which is not one of its sections`)
      if (!newWorldKit(kit).pages.some((p) => p.blocks.some((b) => b.type === r.block.type))) bad.push(`${at}: ${r.id} draws ${r.block.type}, which no page of the kit carries`)
      if (JSON.stringify(r.block.props).includes('{{')) bad.push(`${at}: ${r.id} shows an unfilled slot token`)
      const other = newWorldKitOverview(kit, register === 'day' ? 'night' : 'day').rows.find((x) => x.id === r.id)
      if (r.email && r.email.html === other?.email?.html) bad.push(`${at}: the ${r.id} email is the same in both registers`)
      if (r.email && !doc.querySelector(`[data-kit-row="${r.id}"] [data-kit-surface="email"] iframe`)?.getAttribute('srcdoc')?.includes(r.email.subject)) bad.push(`${at}: the ${r.id} email frame does not hold the kit's email`)
    }
    // 5. The website root inside each frame is server markup the frame portals; the page carries the register for it.
    if (doc.querySelector('[data-kit-overview]')?.getAttribute('data-register') !== register) bad.push(`${at}: the matrix does not carry the register`)
    // 7. The website sheet is inert on the staff page.
    const sheets = [...doc.querySelectorAll('style')].filter((s) => s.textContent.includes('site skin:'))
    if (sheets.length !== 1 || sheets[0].getAttribute('media') !== 'not all' || !sheets[0].textContent.includes('site skin: new-world')) bad.push(`${at}: the New World website sheet is not printed once and inert (${sheets.length} copies)`)
    if (doc.querySelector('[data-kit-stacked]') && doc.querySelectorAll('[data-kit-stacked-row]').length !== 2) bad.push(`${at}: the stacked 390 view does not show two rows`)
    if (/\bMidnight\b|—/.test(doc.querySelectorAll('[data-kit-overview-fonts]')[0]?.textContent ?? doc.textContent)) bad.push(`${at}: the page says Midnight or carries an em dash`)
  }
}
console.error = quiet

// 5. The frame hands the register to the site root: read it from the component, where the frame's children are built.
const matrix = fs.readFileSync('components/admin/theme-studio/kit-overview.tsx', 'utf8')
if (!/data-house-theme="new-world" data-th=\{register\}/.test(matrix)) bad.push('the website section root does not take the register')
// 4. The matrix draws the section through the real renderer and registry, with the registered defaults under the kit's props.
if (!/from '@\/lib\/page-editor\/block-render'/.test(matrix) || !/from '@\/lib\/page-editor\/config'/.test(matrix) || !/<BlockRender config=\{config\} data=\{data\} \/>/.test(matrix) || !/config\.components\[type\]\?\.defaultProps[^\n]*\.\.\.row\.block\.props/.test(matrix)) bad.push('the matrix no longer draws the website section through BlockRender and the block registry')
// 6. Staff only, in the Admin template, and reachable.
const pageSrc = fs.readFileSync(PAGE, 'utf8')
if (!/import \{[^}]*\bAdminTemplate\b[^}]*\} from '@\/components\/templates'/.test(pageSrc) || !/<AdminTemplate\b/.test(pageSrc)) bad.push('the page is not drawn in the Admin template')
if (!/await requireAdmin\('janitor'\)/.test(pageSrc)) bad.push('the page source does not call the staff guard')
if (!guarded) bad.push('the page never asked the staff guard for the janitor role')
if (!fs.readFileSync('app/(main)/admin/appearance/page.tsx', 'utf8').includes('/admin/appearance/kit-overview')) bad.push('Theme Studio does not link to the page')
// 7. No literal colour in the new files.
for (const f of NEW) { const hex = fs.readFileSync(f, 'utf8').replace(/\/\/.*$/gm, '').match(/#[0-9a-fA-F]{3,8}\b|rgba?\(/g); if (hex) bad.push(`${f} holds a literal colour: ${hex.slice(0, 3).join(', ')}`) }

if (bad.length) { console.error(`BLD-214A FAIL\n- ${bad.join('\n- ')}`); process.exit(1) }
console.log(`BLD-214A ok: twelve rows from the live list; ${presets.allOn} draws all twelve and ${presets.someOff} keeps its off rows dimmed with the reason and no frame, on Night and Day`)
