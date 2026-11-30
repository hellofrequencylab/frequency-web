// BLD-214B: /themes/new-world gains the parts of the owner's "Theme Feature Page" screen: the needs row, a kit picker
// with a Night and Day switch and function chips, four live previews, and the Looks row. This probe RUNS the shipped
// code (the repo's own modules and the try-on component; only `server-only` and next/image are stood in for, the image
// as a plain <img>, the way scripts/render does).
//
// It fails unless:
//   1. the try-on data is the seven live kits (the kit index's names and lines) with each kit's functions from the live
//      kit, and the kits really differ in what they switch on;
//   2. the Looks are the theme manifest's, in its order, each with the manifest's register;
//   3. the rendered try-on offers the kits as a radiogroup, a Night and Day radiogroup and the Looks as a radiogroup;
//   4. Day renders a different state from Night on every themed preview, and a Look renders its own register and corners;
//   5. no preview button is anything but the theme's on-accent label, and there is no accent swatch;
//   6. the page mounts the try-on with that data, prints the theme's tokens for it, and carries the needs row of four.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { registerHooks } from 'node:module'
import { pathToFileURL, fileURLToPath } from 'node:url'
import ts from 'typescript'

const root = process.cwd()
const REACT = JSON.stringify(import.meta.resolve('react'))
const IMAGE = `data:text/javascript,${encodeURIComponent(`import React from ${REACT}; export default ({ src, alt }) => React.createElement('img', { src, alt })`)}`
const exists = (file) => fs.existsSync(file) && fs.statSync(file).isFile()
const sourceFile = (base) => [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')].find(exists)
registerHooks({
  resolve(spec, context, next) {
    if (spec === 'server-only') return { url: 'data:text/javascript,', shortCircuit: true }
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
const load = (rel) => import(pathToFileURL(path.join(root, rel)).href)
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8')

const dataFile = 'lib/themes/new-world-try-on.ts'
const islandFile = 'components/frequency/site/pages/themes/new-world-try-on.tsx'
assert.ok(exists(path.join(root, dataFile)) && exists(path.join(root, islandFile)), 'the theme page has no try-on: no kit radiogroup, no Night and Day switch, no Looks row')

const manifest = JSON.parse(read('lib/themes/manifests/new-world.manifest.json'))
const { NEW_WORLD_KIT_INDEX } = await load('lib/sites/kits/new-world-profile-index.ts')
const { newWorldKit } = await load('lib/sites/kits/new-world-variants.ts')
const { NEW_WORLD_FUNCTIONS, newWorldFunctionsFor } = await load('lib/sites/new-world-functions.ts')
const { NEW_WORLD_TRY_KITS, NEW_WORLD_TRY_LOOKS, NEW_WORLD_OWN_LOOK } = await load(dataFile)

// 1. The seven live kits and their functions.
assert.equal(NEW_WORLD_TRY_KITS.length, 7)
assert.deepEqual(NEW_WORLD_TRY_KITS.map((k) => [k.id, k.name, k.who]), NEW_WORLD_KIT_INDEX.map((k) => [k.niche, k.label, k.description]), 'the kits are not the kit index\'s names and lines')
const labelOf = new Map(NEW_WORLD_FUNCTIONS.map((f) => [f.id, f.label]))
for (const k of NEW_WORLD_TRY_KITS) {
  assert.ok(k.functions.length >= 6, `${k.id}: too few function chips`)
  for (const f of k.functions) assert.equal(f.label, labelOf.get(f.id), `${k.id}: chip "${f.label}" is not the one function list's label`)
  // A kit can never offer a function its own tools and the always-on list would not allow.
  const widest = new Set(newWorldFunctionsFor(newWorldKit(k.id).tools, () => true).map((f) => f.id))
  for (const f of k.functions) assert.ok(widest.has(f.id), `${k.id}: chip "${f.label}" is not a function this kit's tools can turn on`)
}
const chipSets = new Set(NEW_WORLD_TRY_KITS.map((k) => k.functions.map((f) => f.id).join()))
assert.ok(chipSets.size >= 3, 'every kit shows the same function chips: picking a kit changes nothing')
assert.ok(NEW_WORLD_TRY_KITS.every((k) => !k.functions.some((f) => /Events$/.test(f.label))), 'a chip says Events; the function is "What\'s Happening"')

// 2. The Looks are the manifest's.
assert.deepEqual(NEW_WORLD_TRY_LOOKS.map((l) => [l.id, l.label, l.register, l.corners, l.type]), manifest.editor.looks.map((l) => [l.id, l.label, l.dials.register, l.dials.corners, l.dials.type]), 'the Looks are not the manifest\'s')
assert.equal(NEW_WORLD_TRY_LOOKS.length, 4)
assert.equal(NEW_WORLD_OWN_LOOK.register, manifest.editor.dials.register.default)

// 3 to 5. The rendered try-on.
const { createElement: h } = await import('react')
const { renderToStaticMarkup } = await import('react-dom/server')
const { NewWorldTryOn } = await load(islandFile)
const render = (initial) => renderToStaticMarkup(h(NewWorldTryOn, { kits: NEW_WORLD_TRY_KITS, looks: NEW_WORLD_TRY_LOOKS, own: NEW_WORLD_OWN_LOOK, photo: { src: '/p.webp', alt: 'A photo' }, initial }))
const group = (html, label) => html.match(new RegExp(`<div[^>]*role="radiogroup"[^>]*aria-label="${label}"[^>]*>([\\s\\S]*?)</div>`))?.[1] ?? ''
const radios = (g) => [...g.matchAll(/<button[^>]*role="radio"[^>]*aria-checked="(true|false)"[^>]*>/g)].map((m) => m[1])
const previews = (html) => [...html.matchAll(/<div class="nwf-th nwf-sfv[^"]*"([^>]*)>/g)].map((m) => m[1])
const attr = (s, name) => s.match(new RegExp(`${name}="([^"]*)"`))?.[1]

const night = render(undefined)
const kitGroup = group(night, 'Kit')
assert.deepEqual(radios(kitGroup), ['true', 'false', 'false', 'false', 'false', 'false', 'false'], 'the seven kits are not one radiogroup with the first chosen')
for (const k of NEW_WORLD_TRY_KITS) assert.ok(kitGroup.includes(`>${k.name}</button>`), `the kit picker has no ${k.name}`)
assert.deepEqual(radios(group(night, 'Night or Day')), ['true', 'false'], 'there is no Night and Day switch opening on Night')
const lookGroup = night.slice(night.indexOf('aria-label="Look"'))
assert.deepEqual(radios(lookGroup), ['false', 'false', 'false', 'false'], 'the four Looks are not one radiogroup with none chosen')
for (const l of NEW_WORLD_TRY_LOOKS) assert.ok(lookGroup.includes(`<b>${l.label}</b>`), `the Looks row has no ${l.label}`)
assert.ok(night.includes(NEW_WORLD_TRY_KITS[0].who), 'the kit line is not shown as text')
assert.equal(previews(night).length, 3, 'the Website, Spotlight and Email previews are not all themed')
for (const cap of ['Website', 'Spotlight', 'Space page', 'Email']) assert.ok(night.includes(`<figcaption>${cap}</figcaption>`), `no ${cap} preview`)

const day = render({ register: 'day' })
assert.deepEqual(radios(group(day, 'Night or Day')), ['false', 'true'])
assert.deepEqual(previews(night).map((p) => attr(p, 'data-th')), ['night', 'night', 'night'])
assert.deepEqual(previews(day).map((p) => attr(p, 'data-th')), ['day', 'day', 'day'], 'the Night and Day switch does not change what the previews render')
assert.ok(previews(day).every((p) => attr(p, 'data-house-theme') === 'new-world'), 'a preview is not scoped to the theme tokens')

const hosts = render({ kit: 'hosts' })
const hostsKit = NEW_WORLD_TRY_KITS.find((k) => k.id === 'hosts')
assert.ok(hosts.includes(hostsKit.who) && !hosts.includes(NEW_WORLD_TRY_KITS[0].who), 'picking a kit does not change the kit line')
assert.ok(hosts.includes(`>${hostsKit.sample.name}<`), 'picking a kit does not change the previews')

const paper = manifest.editor.looks.find((l) => l.id === 'paper')
const paperHtml = render({ look: 'paper' })
assert.deepEqual(previews(paperHtml).map((p) => [attr(p, 'data-th'), attr(p, 'data-site-corners'), attr(p, 'data-type')]), Array(3).fill([paper.dials.register, paper.dials.corners, paper.dials.type]), 'a chosen Look does not set the register and the dials on the previews')
assert.ok(/aria-checked="true"[^>]*class="nwf-look"[\s\S]*?<small>Chosen<\/small>/.test(paperHtml), 'the chosen Look is not marked')

// The styles: the preview button is the theme accent with the theme's on-accent label, tokens only, and no accent swatch.
const css = read('components/frequency/site/pages/themes/new-world-feature.css')
const pvb = css.match(/\.nwf-pvb\{([^}]*)\}/)?.[1] ?? ''
assert.ok(/background:var\(--nw-accent\)/.test(pvb) && /color:var\(--nw-accent-text\)/.test(pvb), 'the preview button is not the accent with the on-accent label')
assert.ok(!/#[0-9a-fA-F]{3,8}\b|rgba?\(/.test(css), 'the page sheet carries a literal colour')
assert.ok(!/swatch/i.test(night), 'the try-on draws accent swatches; the accent is fixed for New World')
const onAccent = read('lib/theme/new-world.ts').match(/--nw-accent-text:([^;]+);/g) ?? []
assert.ok(onAccent.length >= 2 && onAccent.every((d) => /#FFFFFF/i.test(d)), 'the on-accent label is not white in both registers')

// 6. The page.
const page = read('components/frequency/site/pages/themes/frequency-new-world.tsx')
assert.match(page, /<NewWorldTryOn kits=\{NEW_WORLD_TRY_KITS\} looks=\{NEW_WORLD_TRY_LOOKS\} own=\{NEW_WORLD_OWN_LOOK\}/, 'the page does not mount the try-on with the live kits and the manifest Looks')
assert.match(page, /NEW_WORLD_TOKENS_CSS \+ NEW_WORLD_DAY_CSS/, 'the page does not print the theme tokens the previews read, so Day would draw as Night')
assert.match(page, /<NewWorldStage kits status=\{status\} \/>/, 'the picture stage left the try-on section; the new parts are added beside it, not in its place')
assert.match(page, /className="nwf-needs"/, 'the page has no needs row')
const needs = page.match(/const NEEDS[^=]*= \[([\s\S]*?)\n\]/)?.[1] ?? ''
assert.equal((needs.match(/^\s*\[/gm) ?? []).length, 4, 'the needs row is not four cards')
assert.ok(page.indexOf('nwf-hero-shot') < page.indexOf('className="nwf-needs"') && page.indexOf('className="nwf-needs"') < page.indexOf('nwf-cascade'), 'the needs row is not under the hero')
assert.ok(!/Tide or your own accent|Your accent\. Your face/.test(page), 'the page still offers an accent of your own; the accent is fixed for New World')
assert.ok(!/\['Events',/.test(page), 'the Pages list still says Events')

console.log('BLD-214B: seven live kits as a radiogroup, a Night and Day switch that repaints the previews, the four manifest Looks and the needs row')
