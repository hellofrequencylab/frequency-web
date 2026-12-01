// LIVE-2624 probe: a heading that spans the whole row still moves sideways, and dragging it below the line under it swaps the two.
// Measures the consequence through the real layout functions, in process.
import { registerHooks } from 'node:module'
import { pathToFileURL } from 'node:url'
import fs from 'node:fs'
import ts from 'typescript'
registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('@/')) { const base = spec.slice(2); for (const ext of ['.ts', '.tsx', '/index.ts']) if (fs.existsSync(base + ext)) return { url: pathToFileURL(base + ext).href, shortCircuit: true } }
    if (spec.startsWith('.') && ctx.parentURL?.endsWith('.ts')) { const url = new URL(spec, ctx.parentURL); for (const ext of ['.ts', '.tsx']) if (fs.existsSync(url.pathname + ext)) return { url: url.href + ext, shortCircuit: true } }
    return next(spec, ctx)
  },
  load(url, ctx, next) {
    if (url.endsWith('.ts') || url.endsWith('.tsx')) return { format: 'module', source: ts.transpileModule(fs.readFileSync(new URL(url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText, shortCircuit: true }
    return next(url, ctx)
  },
})
const { dragElementPlacement, placeElementWithoutOverlap } = await import(pathToFileURL('lib/sites/editor/layout.ts').href)
const bad = []
const wide = dragElementPlacement({ column: 1, span: 12, row: 1 }, 200, 0, 100, 100, false, 200)
if (wide.column !== 3 || wide.span !== 10) bad.push(`a heading across the row does not move right (got column ${wide.column}, span ${wide.span})`)
const hero = { title: { column: 1, span: 12, row: 1 }, lead: { column: 1, span: 8, row: 2 }, primaryLabel: { column: 1, span: 5, row: 3 } }
const swapped = placeElementWithoutOverlap(hero, 'title', { column: 1, span: 12, row: 2 })
if (swapped.lead.row !== 1 || swapped.primaryLabel.row !== 3) bad.push(`dragging the heading below its line pushes the line down instead of swapping (lead row ${swapped.lead.row}, button row ${swapped.primaryLabel.row})`)
if (bad.length) { console.error('LIVE-2624:\n  ' + bad.join('\n  ')); process.exit(1) }
console.log('LIVE-2624: wide elements move sideways and a drop onto the next line swaps the two')
