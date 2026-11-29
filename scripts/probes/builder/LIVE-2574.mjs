// LIVE-2574 (child of LIVE-EDITOR-SHELL): the Background names in the website editor are true on every theme.
// The four section tones are stored as white / sand / pastel / ink, and the Design tab used to print those as
// names. On a night theme they are not those colours: "White" is a dark raised surface and "Ink" is near white.
// The owner said to rename them. This probe runs the real thing and reads what a person reads:
//   1. the real section inspector is mounted on its Design tab under the Frequency design; each Background
//      button is pressed and the value it stores is caught. The four stored values are still white, sand,
//      pastel, ink, in that order (a label change only: no saved page moves), and the section renderer still
//      reads each one back;
//   2. no button's name is a colour word, the names differ, and each is one plain word in sentence case;
//   3. with a tone set, the readout beside "Background" shows that same name, not the stored id;
//   4. the line Vera shows before a background change uses the same name, never the stored id.
// Run: node scripts/probes/builder/LIVE-2574.mjs
import fs from 'node:fs'
import path from 'node:path'
import { registerHooks } from 'node:module'
import { pathToFileURL, fileURLToPath } from 'node:url'
import ts from 'typescript'
import { JSDOM } from 'jsdom'

const bad = []
const root = process.cwd()
const exists = (file) => fs.existsSync(file) && fs.statSync(file).isFile()
const sourceFile = (base) => [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts'), path.join(base, 'index.tsx')].find(exists)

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
const { WebsiteInspector } = await load('components/sites/editor/inspector.tsx')
const { sectionDisplay } = await load('lib/sites/editor/state.ts')
const { describeWebsiteVeraChange, VERA_SECTION_TONES } = await load('lib/sites/editor/vera-layout.ts')

const STORED = ['white', 'sand', 'pastel', 'ink']
// Words that name a colour or a shade. A Background name made of one of these is only true on some themes.
const COLOUR_WORDS = new Set(['white', 'sand', 'pastel', 'ink', 'black', 'cream', 'bone', 'ivory', 'grey', 'gray', 'charcoal', 'slate', 'stone', 'paper', 'snow', 'light', 'dark', 'pale', 'night', 'day', 'violet', 'purple', 'blue', 'green', 'red', 'pink', 'yellow', 'orange', 'brown', 'beige', 'tan'])

const config = { components: { Cards: { label: 'Cards', fields: { title: { type: 'text', label: 'Title' } }, render: () => null } } }
const block = { type: 'Cards', props: { id: 'cards', title: 'Hello' } }
const docWith = (tone) => ({ root: { props: tone ? { websiteLayout: { cards: { desktop: { tone } } } } : {} }, content: [block] })
const background = (node) => node.querySelector('[role="group"][aria-label="Background"]')
const quiet = console.error
console.error = () => {}
async function mount(tone, check) {
  const node = w.document.createElement('div'); w.document.body.append(node)
  const mounted = createRoot(node)
  const sent = []
  try {
    await act(async () => mounted.render(h(WebsiteInspector, { config, block, doc: docWith(tone), device: 'desktop', part: 'design', onChange() {}, onDisplay() {}, onBase: (patch) => sent.push(patch) })))
    await check(node, sent)
  } catch (error) { bad.push(`could not run the section inspector's Design tab: ${String(error?.message ?? error).slice(0, 200)}`) }
  await act(async () => mounted.unmount()); node.remove()
}

// 1 and 2: press each button, catch what it stores, read its name.
const names = {}
await mount(null, async (node, sent) => {
  const group = background(node)
  if (!group) { bad.push('the Design tab draws no Background control'); return }
  const buttons = Array.from(group.querySelectorAll('button'))
  if (buttons.length !== STORED.length) bad.push(`the Background control offers ${buttons.length} tones, not ${STORED.length}`)
  for (const b of buttons) {
    const before = sent.length
    await act(async () => b.click())
    const tone = sent[before]?.tone
    names[tone] = (b.textContent ?? '').trim()
  }
  const stored = sent.map((p) => p.tone)
  if (stored.join(',') !== STORED.join(',')) bad.push(`the Background buttons store ${stored.join(', ')}; saved pages hold ${STORED.join(', ')}, in that order`)
})
if ([...VERA_SECTION_TONES].join(',') !== STORED.join(',')) bad.push(`Vera's tones are ${[...VERA_SECTION_TONES].join(', ')}, not ${STORED.join(', ')}`)
for (const tone of STORED) {
  if (sectionDisplay(docWith(tone), 'cards', 'desktop').tone !== tone) bad.push(`a saved "${tone}" background is no longer read back from the page`)
  const name = names[tone]
  if (!name) { bad.push(`the stored tone "${tone}" has no name on its button`); continue }
  if (name.toLowerCase().split(/[^a-z]+/).some((word) => COLOUR_WORDS.has(word))) bad.push(`the stored tone "${tone}" is named "${name}": a colour word, which is wrong on a night theme`)
  if (!/^[A-Z][a-z]+$/.test(name)) bad.push(`the name "${name}" is not one plain word in sentence case`)
}
if (new Set(Object.values(names)).size !== Object.values(names).length) bad.push(`two tones share a name: ${Object.values(names).join(', ')}`)

// 3: the readout beside "Background" with a tone set.
for (const tone of STORED) await mount(tone, async (node) => {
  const readout = background(node)?.parentElement?.querySelector('.l em')?.textContent?.trim()
  if (readout !== names[tone]) bad.push(`with "${tone}" stored, the Background readout says "${readout}", not "${names[tone]}"`)
  const pressed = Array.from(background(node)?.querySelectorAll('button[aria-pressed="true"]') ?? []).map((b) => b.textContent?.trim())
  if (pressed.join(',') !== String(names[tone])) bad.push(`with "${tone}" stored, the pressed Background button is "${pressed.join(', ')}", not "${names[tone]}"`)
})
console.error = quiet

// 4: the line Vera shows before a background change.
for (const tone of STORED) {
  const line = describeWebsiteVeraChange({ kind: 'tone', sectionId: 'cards', tone }, docWith(null), config)
  const name = String(names[tone] ?? '').toLowerCase()
  if (!name || line !== `Give Cards the ${name} background`) bad.push(`Vera's line for "${tone}" reads "${line}"; the editor calls that background "${names[tone]}"`)
}

if (bad.length) { console.error(`LIVE-2574 FAIL\n- ${bad.join('\n- ')}`); process.exit(1) }
console.log(`LIVE-2574 ok: Background names ${STORED.map((t) => `${t} -> ${names[t]}`).join(', ')}; stored values unchanged; Vera's line and the readout use the same names`)
process.exit(0)
