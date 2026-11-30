// BLD-214E: the New World "Web Theme" acceptance screen (the owner's handoff, screen 1 of 6) is a staff page in Theme Studio.
// This probe RUNS the shipped planner (lib/sites/new-world-web-theme.ts) over every live kit, page and Look, and renders the framed
// Home through New World's own block family, so it measures what the screen draws, not that the files exist.
//
// It fails unless:
//   1. the screen state round-trips through its one path segment, and anything the screen never writes is refused (a 404);
//   2. every one of the seven live kits draws all its own pages, each block carrying its registered defaults (the kit apply path);
//   3. Night and Day, and each manifest Look, reach the site root: register, Type voice, Motion and Images, and the global looks
//      (corners, spacing, header, footer) that differ from the theme's own;
//   4. a kit without the Book tool draws no booking or services section on Home (the live function cut);
//   5. the framed Home renders the kit's own headline, and a block's site link keeps the screen state (so a click inside the
//      frame stays on the same kit, register and dials);
//   6. the staff page is staff only in admin chrome, Theme Studio links to it with a button, the frame is staff only and wears
//      the website reset, and no new UI file carries a literal colour.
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
    const raw = fs.readFileSync(file, 'utf8')
    // A server action module (the blocks' forms post to one) is never called while drawing: stand its exports in, unloaded.
    if (/^\s*['"]use server['"]/.test(raw)) {
      const names = [...raw.matchAll(/export\s+async\s+function\s+(\w+)/g)].map((m) => m[1])
      return { format: 'module', source: names.map((n) => `export async function ${n}() { return null }`).join('\n'), shortCircuit: true }
    }
    const source = ts.transpileModule(raw, { fileName: file, compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText
    return { format: 'module', source, shortCircuit: true }
  },
})

const planPath = path.join(root, 'lib/sites/new-world-web-theme.ts')
assert.ok(exists(planPath), 'lib/sites/new-world-web-theme.ts is missing: there is no Web Theme screen to draw')
const W = await import(pathToFileURL(planPath).href)
const { newWorldBlocks } = await import(pathToFileURL(path.join(root, 'components/page-editor/blocks/new-world.tsx')).href)
const { renderToStaticMarkup } = await import('react-dom/server')
const { createElement } = await import('react')
const defaults = (type) => newWorldBlocks[type]?.defaultProps

// 1. One path segment carries the whole state; nothing else is accepted.
const own = W.readWebThemeSegment('own')
assert.deepEqual(own, { kit: 'general', look: 'own', set: {} }, 'own is the theme default')
const paper = W.webThemeWith(W.webThemeWith(own, { kit: 'hosts' }), { look: 'paper' })
const dayPill = W.webThemeWith(W.webThemeWith(paper, { dial: ['register', 'day'] }), { dial: ['header', 'pill'] })
for (const s of [own, paper, dayPill]) assert.deepEqual(W.readWebThemeSegment(W.webThemeSegment(s)), s, `the state ${W.webThemeSegment(s)} does not survive its segment`)
for (const bad of ['kit-nowhere', 'look-velvet', 'register-dusk', 'hero-photo', 'accent-violet', 'x', 'kit-hosts.', '-day']) assert.equal(W.readWebThemeSegment(bad), null, `${bad} should be refused`)
assert.equal(W.webThemeEdited(paper), false, 'a Look alone is not Edited')
assert.equal(W.webThemeEdited(dayPill), true, 'a dial changed after a Look shows Edited')
assert.equal(W.webThemeDiffers(W.webThemeWith(own, { dial: ['register', 'day'] })), false, 'the register alone does not light the More dot')
assert.deepEqual(W.webThemeWith(dayPill, { reset: true }), { kit: 'hosts', look: 'own', set: { register: 'day' } }, 'Reset keeps the kit and the register and clears the rest')

// 2. Seven kits, every page each ships, every block with its registered defaults.
assert.equal(W.WEB_THEME_KITS.length, 7, 'the screen must offer the seven live New World kits')
for (const { id } of W.WEB_THEME_KITS) {
  const state = W.webThemeWith(own, { kit: id })
  const pages = W.webThemePages(id)
  assert.ok(pages.length >= 4 && pages[0].slug === 'home', `${id}: the kit's pages are missing`)
  for (const p of pages) {
    const f = W.webThemeFrame(state, p.slug, defaults)
    assert.ok(f, `${id}/${p.slug} draws nothing`)
    assert.ok(f.page.doc.content.length > 0, `${id}/${p.slug} has no blocks`)
    for (const b of f.page.doc.content) {
      assert.ok(newWorldBlocks[b.type], `${id}/${p.slug}: ${b.type} is not a New World block`)
      for (const k of Object.keys(defaults(b.type) ?? {})) assert.ok(k in b.props, `${id}/${p.slug}: ${b.type} lost its default ${k}`)
    }
    assert.ok(!f.nav.some((n) => /\/booking$/.test(n.href)), `${id}: Book is the header button, not a menu item`)
  }
  assert.equal(W.webThemeFrame(state, 'nowhere', defaults), null, 'a page the kit does not ship must 404')
}

// 3. Night, Day and each Look reach the site root.
const at = (s) => W.webThemeFrame(s, 'home', defaults)
const night = at(own)
assert.equal(night.skin.register, 'night', 'New World starts at Night')
assert.deepEqual(night.skin.dials, { type: 'caps', motion: 'full', image: 'glow' }, 'the theme own dials')
assert.deepEqual(night.look, {}, 'the theme own look writes no override')
assert.equal(night.fullFooter, true)
assert.equal(at(W.webThemeWith(own, { dial: ['register', 'day'] })).skin.register, 'day', 'Day does not reach the site root')
const looks = Object.fromEntries(W.WEB_THEME_LOOKS.map((l) => [l.id, at(W.webThemeWith(own, { look: l.id }))]))
assert.deepEqual(W.WEB_THEME_LOOKS.map((l) => l.id), ['own', 'studio', 'nightline', 'paper', 'trade'], 'the manifest Looks')
assert.deepEqual([looks.paper.skin.register, looks.paper.skin.dials, looks.paper.look, looks.paper.fullFooter], ['day', { type: 'editorial', motion: 'off', image: 'mono' }, { corners: 'square', spacing: 'balanced', footer: 'minimal' }, false], 'Paper')
assert.deepEqual([looks.studio.skin.register, looks.studio.look.header, looks.studio.skin.dials.image], ['day', 'pill', 'clean'], 'Studio')
assert.deepEqual([looks.trade.skin.register, looks.trade.look, looks.trade.skin.dials], ['night', { corners: 'subtle', spacing: 'compact' }, { type: 'caps', motion: 'calm', image: 'grain' }], 'Trade')
assert.equal(at(W.webThemeWith(own, { dial: ['header', 'centered'] })).look.header, 'centered', 'the header dial does not reach the root')

// 4. Hosts has no Book tool: Home draws no open times and no ways in.
const hosts = at(W.webThemeWith(own, { kit: 'hosts' }))
for (const t of ['NewWorldOpenings', 'NewWorldOffers']) assert.ok(!hosts.page.doc.content.some((b) => b.type === t), `Hosts Home still draws ${t}`)
assert.ok(!hosts.functions.includes('booking') && !hosts.functions.includes('services'), 'Hosts Home still carries booking or services')
assert.ok(night.functions.includes('booking'), 'Your place Home has booking on')

// 5. The framed Home renders the kit's own words, and a site link keeps the state.
const frame = at(dayPill)
const html = frame.page.doc.content.map((b) => renderToStaticMarkup(newWorldBlocks[b.type].render({ ...b.props, puck: { metadata: { links: frame.links } } }))).join('')
assert.ok(html.includes('Twenty seats.'), 'the Hosts hero headline did not render')
const seg = W.webThemeSegment(dayPill)
assert.ok(html.includes(`href="/themes/new-world/web-theme/${seg}/booking"`), 'a block link inside the frame loses the screen state')
assert.equal(frame.cta?.href, `/themes/new-world/web-theme/${seg}/booking`, 'the header button goes to the kit Book page')
assert.ok(!/Midnight/.test(html) && !/—/.test(html), 'banned words or em dashes in the drawn page')
void createElement

// 6. The routes and the Theme Studio button.
const read = (f) => (assert.ok(exists(f), `${f} is missing`), fs.readFileSync(f, 'utf8'))
const page = read('app/(main)/admin/appearance/web-theme/page.tsx')
assert.ok(/await requireAdmin\('janitor'\)/.test(page) && /<AdminTemplate/.test(page), 'the screen must be staff only in admin chrome')
assert.ok(/<SpecimenFrame[^>]*src=\{frameSrc\}/.test(page) && /webThemeFrameHref\(/.test(page), 'the screen must frame the site')
assert.ok(/href="\/admin\/appearance\/web-theme"/.test(read('app/(main)/admin/appearance/page.tsx')), 'Theme Studio has no button to the Web Theme screen')
const body = read('components/sites/new-world-web-theme-frame.tsx')
assert.ok(/await requireAdmin\('janitor'\)/.test(body) && /notFound\(\)/.test(body) && /<SiteDesignReset \/>/.test(body) && /<SiteChrome/.test(body) && /<WebsiteDocument/.test(body), 'the frame must be staff only, 404 on a bad state and draw the real site chrome and document')
for (const f of ['app/(demo)/themes/new-world/web-theme/[state]/page.tsx', 'app/(demo)/themes/new-world/web-theme/[state]/[page]/page.tsx']) assert.ok(/index: false/.test(read(f)) && /NewWorldWebThemeFramePage/.test(read(f)), `${f} must draw the frame and stay out of search`)
for (const f of ['app/(main)/admin/appearance/web-theme/page.tsx', 'app/(main)/admin/appearance/web-theme/specimen-frame.tsx', 'components/sites/new-world-web-theme-frame.tsx']) assert.ok(!/#[0-9a-fA-F]{3,8}\b|rgba?\(/.test(read(f)), `${f} carries a literal colour`)

console.log('BLD-214E: seven kits, every page, Night and Day and four Looks reach the site root, Hosts cuts Book, links keep the state, staff only')
