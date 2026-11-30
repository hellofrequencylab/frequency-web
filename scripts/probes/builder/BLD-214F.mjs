// BLD-214F: the New World "Templates" acceptance screen (the handoff's Templates.dc.html, screen 6 of 6) is a live staff page.
// This probe RUNS the shipped code: the pure builder (lib/theme/new-world-templates.ts) on the real kits, and the page itself
// rendered to HTML with react-dom/server (only the admin guard, the admin shell, next/link and the wordmark image are stubbed).
//
// It fails unless:
//   1. every one of the seven live kits builds, and the rows each surface draws are that surface's own live rows: the Spotlight's
//      offer doors and open times (lib/spotlight/new-world-kit-content.ts), the website Home's sections with their slot tokens
//      resolved (lib/sites/kits/new-world-variants.ts), and the email each function sends, whose subject is the one the real
//      email module builds (lib/theme/new-world-kit-email.ts);
//   2. a row is marked shared only when its title shows on every other surface listing rows for that function;
//   3. switching a function off removes it from all four surfaces, and a function the kit has off on its website is never drawn there;
//   4. the rendered page shows the kit's own words (never the handoff's Tidewater Club sample), wears New World's tokens only inside the
//      specimen panels, follows the Night and Day switch, keeps white labels on the accent buttons, and has no colour literal, em dash
//      or "Midnight" in its source;
//   5. Theme Studio links to the page with a button, and the page asks for a janitor.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { registerHooks } from 'node:module'
import { pathToFileURL, fileURLToPath } from 'node:url'
import ts from 'typescript'

const root = process.cwd()
const PAGE = 'app/(main)/admin/appearance/templates/page.tsx'
const CSS = 'app/(main)/admin/appearance/templates/templates-css.ts'
const LIB = 'lib/theme/new-world-templates.ts'
for (const f of [PAGE, CSS, LIB]) assert.ok(fs.existsSync(path.join(root, f)), `${f} is missing: there is no Templates screen for New World`)

const STUB = {
  '@/lib/admin/guard': 'export async function requireAdmin(tier){ globalThis.__tier = tier }',
  '@/components/templates': "import { jsx, jsxs } from 'react/jsx-runtime'; export const AdminTemplate = (p) => jsxs('main', { 'data-admin': '', children: [jsx('h1', { children: p.title }), p.actions, p.children] }); export const AdminSection = (p) => jsxs('section', { children: [p.title ? jsx('h2', { children: p.title }) : null, p.description ? jsx('p', { children: p.description }) : null, p.children] })",
  'next/link': "import { jsx } from 'react/jsx-runtime'; export default function Link({ href, scroll, prefetch, ...p }) { return jsx('a', { href, ...p }) }",
  '@/components/layout/wordmark': "import { jsx } from 'react/jsx-runtime'; export const Wordmark = () => jsx('span', { 'data-wordmark': '' })",
}
const exists = (file) => fs.existsSync(file) && fs.statSync(file).isFile()
const sourceFile = (base) => [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')].find(exists)
registerHooks({
  resolve(spec, context, next) {
    if (spec === 'server-only') return { url: 'data:text/javascript,', shortCircuit: true }
    if (STUB[spec]) return { url: `stub:${spec}`, shortCircuit: true }
    const from = context.parentURL?.startsWith('file:') ? path.dirname(fileURLToPath(context.parentURL)) : root
    const base = spec.startsWith('@/') ? path.join(root, spec.slice(2)) : spec.startsWith('.') ? path.resolve(from, spec) : null
    const file = base && !base.includes(`${path.sep}node_modules${path.sep}`) ? sourceFile(base) : null
    if (file) return { url: pathToFileURL(file).href, shortCircuit: true }
    return next(spec, context.parentURL?.startsWith('stub:') ? { ...context, parentURL: pathToFileURL(path.join(root, 'package.json')).href } : context)
  },
  load(url, context, next) {
    if (url.startsWith('stub:')) return { format: 'module', source: STUB[url.slice(5)], shortCircuit: true }
    if (url.startsWith('file:') && url.endsWith('.json') && !url.includes('/node_modules/')) return { format: 'json', source: fs.readFileSync(fileURLToPath(url), 'utf8'), shortCircuit: true }
    if (!url.startsWith('file:') || !/\.tsx?$/.test(url) || url.includes('/node_modules/')) return next(url, context)
    const file = fileURLToPath(url)
    const source = ts.transpileModule(fs.readFileSync(file, 'utf8'), { fileName: file, compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText
    return { format: 'module', source, shortCircuit: true }
  },
})
const load = (f) => import(pathToFileURL(path.join(root, f)).href)

const { newWorldTemplates, NEW_WORLD_TEMPLATE_SURFACES } = await load(LIB)
const { newWorldKitSpotlightContent } = await load('lib/spotlight/new-world-kit-content.ts')
const { newWorldKit, NEW_WORLD_KIT_NICHES } = await load('lib/sites/kits/new-world-variants.ts')
const { newWorldKitEmail, newWorldKitEmailFrom } = await load('lib/theme/new-world-kit-email.ts')
const { NEW_WORLD_FUNCTIONS, newWorldSectionFunction } = await load('lib/sites/new-world-functions.ts')
assert.equal(NEW_WORLD_KIT_NICHES.length, 7, 'New World ships seven kits')

const words = (v) => String(v ?? '').replace(/\{\{[^|}]*\|([^}]*)\}\}/g, '$1')
for (const kit of NEW_WORLD_KIT_NICHES) {
  const t = newWorldTemplates(kit)
  const c = newWorldKitSpotlightContent(kit)
  const home = newWorldKit(kit).pages.find((p) => p.slug === 'home').blocks
  const on = new Set(home.map((b) => newWorldSectionFunction(b.type)).filter(Boolean))
  assert.equal(t.kit, kit)
  assert.equal(t.name, c.name, `${kit}: the screen draws the kit's own Space name`)
  // 1. Spotlight services are the kit's offer doors, word for word.
  const services = t.sections.find((s) => s.id === 'services')
  if (c.offers.length) assert.deepEqual(services.rows.spotlight.map((r) => [r.t, r.pm]), c.doors.filter((d) => d.id.startsWith('offer-')).map((d) => [d.title, d.meta]), `${kit}: Spotlight service rows are not the kit's offer doors`)
  // 1. Website rows are the Home blocks' rows, tokens resolved.
  for (const [id, type, field] of [['services', 'NewWorldOffers', 'name'], ['events', 'NewWorldCalendar', 'title'], ['shop', 'NewWorldShop', 'name']]) {
    const sec = t.sections.find((s) => s.id === id)
    const b = home.find((x) => x.type === type)
    if (!b) { assert.ok(!sec || sec.rows.site === null, `${kit}: ${id} is drawn on the website although the kit's Home has no such section`); continue }
    assert.deepEqual(sec.rows.site.map((r) => r.t), b.props.rows.map((r) => words(r[field]).trim()), `${kit}: website ${id} rows are not the kit's Home rows`)
    for (const r of sec.rows.site) assert.ok(!r.t.includes('{{') && !r.pm.includes('{{'), `${kit}: a slot token leaked onto the website specimen`)
  }
  // 1. Each email is the one the function sends, with the real module's subject; Space and email only for functions on.
  const { brand, facts } = newWorldKitEmailFrom(c)
  for (const sec of t.sections) {
    const f = NEW_WORLD_FUNCTIONS.find((x) => x.id === sec.id)
    if (!on.has(sec.id)) { assert.equal(sec.rows.email, null); assert.equal(sec.rows.space, null); continue }
    const real = newWorldKitEmail(f.email, { ...brand, accent: { fill: '#1AA7C0', text: '#3FC1D6' }, siteUrl: 'https://example.org', siteLabel: 'site', unsubscribeUrl: 'https://example.org/u' }, facts)
    assert.equal(sec.email.subject, real.subject, `${kit}: ${sec.id} email subject differs from the email module`)
    for (const r of sec.rows.email) assert.ok(real.text.includes(r.t), `${kit}: ${sec.id} email row "${r.t}" is not in the real email`)
    // 2. Shared means the title is on every other surface that lists rows.
    const listing = NEW_WORLD_TEMPLATE_SURFACES.filter((s) => sec.rows[s]?.length)
    for (const s of listing) for (const r of sec.rows[s]) assert.equal(r.shared, listing.length > 1 && listing.every((o) => sec.rows[o].some((x) => x.t === r.t)), `${kit}: ${s} row "${r.t}" has the wrong shared mark`)
  }
  // 3. Off everywhere.
  for (const id of t.sections.map((s) => s.id)) {
    const cut = newWorldTemplates(kit, id)
    assert.ok(!cut.sections.some((s) => s.id === id), `${kit}: ${id} switched off still has a section`)
    assert.equal(cut.sections.length, t.sections.length - 1, `${kit}: switching ${id} off took another function with it`)
  }
}
const studios = newWorldTemplates('studios')
assert.ok(studios.sections.find((s) => s.id === 'services').rows.spotlight.some((r) => r.t === 'Drop in' && r.shared), 'Still House: "Drop in" is not shared between the Spotlight, website and email')

// 4. The page itself, rendered.
const React = await import('react')
const { renderToStaticMarkup } = await import('react-dom/server')
const Page = (await load(PAGE)).default
const render = async (q) => renderToStaticMarkup(await Page({ searchParams: Promise.resolve(q) }))
const night = await render({ kit: 'studios' })
assert.equal(globalThis.__tier, 'janitor', 'the page does not ask for a janitor')
assert.ok(night.includes('Still House') && night.includes('Studio tea') && night.includes('Drop in'), 'the page does not show the Studios kit\'s own rows')
assert.ok(!/Tidewater/i.test(night), 'the page shows the handoff sample Space')
assert.ok(night.includes("What's Happening") || night.includes('What&#x27;s Happening'), 'the page does not name What\'s Happening')
const themed = [...night.matchAll(/<[^>]*data-house-theme="new-world"[^>]*>/g)].map((m) => m[0])
assert.equal(themed.length, 4, 'expected four specimen panels wearing New World (Spotlight, Space card, website, email)')
assert.ok(!/<main[^>]*data-house-theme/.test(night), 'the admin chrome itself wears the theme')
assert.equal(themed.filter((tag) => tag.includes('data-th="night"')).length, 3, 'Night does not reach the three themed surfaces')
const day = await render({ kit: 'studios', th: 'day' })
assert.equal([...day.matchAll(/<[^>]*data-house-theme="new-world"[^>]*>/g)].filter((m) => m[0].includes('data-th="day"')).length, 4, 'Day does not reach every specimen')
const offShop = await render({ kit: 'studios', off: 'shop' })
assert.ok(!offShop.includes('Studio tea') && !offShop.includes('The order email'), 'Shop off still shows on a surface')
assert.ok(night.includes('--nw-text-on-accent:#FFFFFF') && /\.nwt-btn\{[^}]*color:var\(--nw-text-on-accent\)/.test(night), 'accent buttons do not carry the white label token')
for (const f of [PAGE, CSS, LIB]) {
  const src = fs.readFileSync(path.join(root, f), 'utf8')
  assert.ok(!/#[0-9a-fA-F]{3,8}\b(?![\w-])/.test(src.replace(/data-k|#[a-z-]+"/g, '')), `${f} carries a colour literal`)
  assert.ok(!src.includes('—'), `${f} carries an em dash`)
  assert.ok(!/midnight/i.test(src), `${f} says Midnight`)
}
// 5. Theme Studio links to it.
const studio = fs.readFileSync(path.join(root, 'app/(main)/admin/appearance/page.tsx'), 'utf8')
assert.ok(/href="\/admin\/appearance\/templates"/.test(studio), 'Theme Studio has no button to the Templates screen')
void React
console.log('BLD-214F ok: seven kits on four surfaces from live code, off hides everywhere, Night and Day, specimens fenced, linked from Theme Studio')
