// BLD-214C: the "Spotlight Layouts" acceptance screen exists and every New World link-page layout has a designed
// "no links yet" state. This probe RUNS the shipped code (the repo's own components; only `server-only` and the two
// framework tags next/link and next/image are stood in for, as a plain <a> and <img>, the way scripts/render does):
// it renders the staff page's frames in Night and Day, with a main button and with no links, and a Space's own Profile
// link page with no links.
//
// It fails unless:
//   1. the frames draw the six real layouts (the registry's ids, in its order) in both registers;
//   2. with a main button, every layout carries at least one button and no empty line;
//   3. with no links, every layout carries one non-blank empty line in a dashed box and no button at all;
//   4. a Space's own Profile link page with no links says so instead of ending under the name;
//   5. the staff page is gated to staff, draws both states, and is linked from the New World checks page.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { registerHooks } from 'node:module'
import { pathToFileURL, fileURLToPath } from 'node:url'
import ts from 'typescript'

const root = process.cwd()
const REACT = JSON.stringify(import.meta.resolve('react'))
const stub = (src) => `data:text/javascript,${encodeURIComponent(`import React from ${REACT}; const { createElement } = React; ${src}`)}`
const LINK = stub(" export default ({ href, className, children }) => createElement('a', { href, className }, children)")
const IMAGE = stub(" export default ({ src, alt, className }) => createElement('img', { src, alt, className })")
const exists = (file) => fs.existsSync(file) && fs.statSync(file).isFile()
const sourceFile = (base) => [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')].find(exists)
registerHooks({
  resolve(spec, context, next) {
    if (spec === 'server-only') return { url: 'data:text/javascript,', shortCircuit: true }
    if (spec === 'next/link') return { url: LINK, shortCircuit: true }
    if (spec === 'next/image') return { url: IMAGE, shortCircuit: true }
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

const framesFile = path.join(root, 'components/spotlight/new-world-layouts-acceptance.tsx')
assert.ok(exists(framesFile), 'there is no Spotlight Layouts acceptance screen (components/spotlight/new-world-layouts-acceptance.tsx)')
const { createElement: h } = await import('react')
const { renderToStaticMarkup } = await import('react-dom/server')
const { NewWorldLayoutFrames } = await import(pathToFileURL(framesFile).href)
const { NEW_WORLD_KIT_LAYOUTS, NewWorldKitSpotlightLayout } = await import(pathToFileURL(path.join(root, 'components/spotlight/new-world-kit-layouts.tsx')).href)
const content = await import(pathToFileURL(path.join(root, 'lib/spotlight/new-world-kit-content.ts')).href)

const IDS = NEW_WORLD_KIT_LAYOUTS.map((l) => l.id)
assert.equal(IDS.length, 6, 'the registry no longer lists six layouts')
/** Each frame's markup, by layout id, with the inlined stylesheet removed. */
const frames = (html) => html.split('<figure').slice(1).map((f) => f.replace(/<style>[\s\S]*?<\/style>/g, ''))
const text = (s) => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()

for (const register of ['night', 'day']) {
  for (const state of ['button', 'empty']) {
    const fs_ = frames(renderToStaticMarkup(h(NewWorldLayoutFrames, { register, state })))
    const where = `${register}, ${state}`
    assert.deepEqual(fs_.map((f) => f.match(/data-layout="([^"]+)"/)?.[1]), IDS, `${where}: the frames are not the six real layouts in the registry's order`)
    fs_.forEach((f, i) => {
      const id = IDS[i]
      assert.ok(f.includes(`data-th="${register}"`) && f.includes('data-house-theme="new-world"'), `${where}: ${id} is not drawn in the ${register} register`)
      assert.ok(f.includes(NEW_WORLD_KIT_LAYOUTS[i].label) && f.includes(NEW_WORLD_KIT_LAYOUTS[i].blurb), `${where}: ${id} has no name and blurb`)
      const empty = f.match(/<p class="nws-empty"[^>]*>([\s\S]*?)<\/p>/)
      const buttons = (f.match(/class="nws-btn[ "]/g) ?? []).length
      if (state === 'button') {
        assert.ok(buttons >= 1, `${where}: ${id} has no button`)
        assert.equal(empty, null, `${where}: ${id} shows the empty line beside its doors`)
      } else {
        assert.ok(empty && text(empty[1]).length >= 12, `${where}: ${id} has no "no links yet" line; the frame is blank under its header`)
        assert.match(text(empty[1]), /no links yet/i, `${where}: ${id}'s empty line does not say there are no links yet`)
        assert.equal(buttons, 0, `${where}: ${id} still draws a button with nothing to open`)
        assert.ok(!/href=/.test(f), `${where}: ${id} still carries a link`)
      }
    })
  }
}

// The empty line is a dashed box drawn from the theme's own tokens, no literal colour.
const { NEW_WORLD_KIT_LAYOUTS_CSS } = await import(pathToFileURL(path.join(root, 'components/spotlight/new-world-kit-layouts-css.ts')).href)
const rule = NEW_WORLD_KIT_LAYOUTS_CSS.match(/\.nws-empty\{([^}]*)\}/)?.[1] ?? ''
assert.match(rule, /border:[^;]*dashed/, 'the empty line is not a dashed box')
assert.ok(!/#[0-9a-fA-F]{3,8}\b|rgba?\(/.test(rule), 'the empty line carries a literal colour')

// 4. A real page: a Space's own Profile link page with no links.
const bare = content.newWorldProfilePageContent({ name: 'Harbor Plumbing', tagline: null, about: null, portrait: null, cover: null, links: [] })
assert.equal(content.newWorldSpotlightIsEmpty(bare), true)
const bareHtml = renderToStaticMarkup(h(NewWorldKitSpotlightLayout, { layout: 'new-world-kit:profile', content: bare })).replace(/<style>[\s\S]*?<\/style>/g, '')
assert.match(bareHtml, /<p class="nws-empty"[^>]*>No links yet\.<\/p>/, 'a Space link page with no links ends under the name with nothing')
// A page that has a way in is never called empty.
const linked = content.newWorldProfilePageContent({ name: 'Harbor Plumbing', tagline: null, about: null, portrait: null, cover: null, links: [{ label: 'Book', url: 'https://example.com/book' }] })
assert.equal(content.newWorldSpotlightIsEmpty(linked), false)
assert.equal(content.newWorldSpotlightIsEmpty(content.newWorldKitSpotlightContent('general', { sample: false })), false)

// 5. The staff page.
const pageFile = path.join(root, 'app/(main)/admin/appearance/spotlight-layouts/page.tsx')
assert.ok(exists(pageFile), 'there is no staff page at /admin/appearance/spotlight-layouts')
const page = fs.readFileSync(pageFile, 'utf8')
assert.match(page, /await requireAdmin\('janitor'\)/, 'the page is not gated to staff')
assert.match(page, /AdminTemplate/, 'the page is not on the Admin template')
assert.ok(/state="button"/.test(page) && /state="empty"/.test(page), 'the page does not draw both states')
assert.match(page, /register === 'day' \? 'day' : 'night'/, 'the page cannot switch to Day')
assert.match(fs.readFileSync(path.join(root, 'app/(main)/admin/appearance/conformance/page.tsx'), 'utf8'), /href="\/admin\/appearance\/spotlight-layouts"/, 'the New World checks page does not link to it')

console.log('BLD-214C: six real layouts in Night and Day, each with a main button and with a designed "no links yet" state')
