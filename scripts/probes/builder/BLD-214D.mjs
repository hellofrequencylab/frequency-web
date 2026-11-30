// BLD-214D: the staff New World checks page is cut to the owner's Conformance acceptance screen (BLD-214), with live values.
// This probe RUNS the shipped report (lib/theme/new-world-conformance.ts) for both registers and renders the shipped page body
// (components/admin/new-world-conformance-report.tsx) to markup. Nothing is replaced but `server-only`.
//
// It fails unless:
//   1. each register lays out the screen's ten checks, numbered 01 to 10 in its order, each with a method, the screen's
//      threshold, a measured value and a result, and every result agrees with the live invariants (newWorldConformance);
//   2. Contrast measures every text token on every ground from the theme contract: the Day register fails on the pair the
//      contract really holds under 4.5:1 (recomputed here from the contract with the WCAG formula) and draws that pair,
//      and the Night register holds;
//   3. the checks that need a browser say Not checked with a reason, never Pass; the summary, status and tone follow the
//      counts; the owner's white button label exception is named with its measured ratio;
//   4. the rendered body carries the table, ten rows, the result words, the register label and, on Day, the failing pair's
//      swatch wearing the contract tokens it names; no em dash and never "Midnight";
//   5. the page reads the register from the address (?register=day) and draws this report in the admin template.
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
    const source = ts.transpileModule(fs.readFileSync(file, 'utf8'), { fileName: file, compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText
    return { format: 'module', source, shortCircuit: true }
  },
})

const model = await import(pathToFileURL(path.join(root, 'lib/theme/new-world-conformance.ts')).href)
assert.equal(typeof model.newWorldConformanceReport, 'function', 'no newWorldConformanceReport: the page cannot draw the acceptance screen')
const night = model.newWorldConformanceReport('night'), day = model.newWorldConformanceReport('day')
const live = Object.fromEntries(model.newWorldConformance().map((r) => [r.id, r]))

// 1. The screen's ten checks, in order, with its thresholds.
const SCREEN = [
  ['Contrast', 'Text 4.5:1, headline scale 3:1'], ['No literal colours in blocks', '0 literals'], ['Height holds across type voices', 'Within 8%'],
  ['Motion is additive', '0 px layout shift, nothing hidden'], ['Reduced motion wins', '0 running animations'], ['Empty states designed', 'All lists and slots'],
  ['Hidden functions leave no gap', '0 px gap, 0 orphan nodes'], ['Reset is total', '0 dials differ'], ['Surfaces show the same rows', 'Rows identical on all 4'],
  ['Dial change repaints fast', 'Under 100 ms'],
]
const LIVE_ID = [null, 'literals', 'height', 'motion-additive', 'reduced-motion', 'empty-states', 'hidden-functions', 'reset', 'surface-parity', 'repaint']
for (const report of [night, day]) {
  assert.equal(report.checks.length, 10, `${report.register}: the screen draws ten checks`)
  report.checks.forEach((c, i) => {
    assert.equal(c.no, String(i + 1).padStart(2, '0'), `${report.register}: check ${i + 1} is numbered ${c.no}`)
    assert.deepEqual([c.name, c.threshold], SCREEN[i], `${report.register}: check ${c.no} is not the screen's`)
    assert.ok(c.method.length > 15 && c.measured.length > 0, `${report.register}: check ${c.no} has no method or measured value`)
    const id = LIVE_ID[i]
    if (id) {
      const want = live[id].result === 'skip' ? 'skip' : live[id].result === 'fail' ? 'fail' : 'pass'
      assert.equal(c.result, want, `${report.register}: check ${c.no} says ${c.result}, the live invariant says ${live[id].result}`)
    }
  })
}

// 2. Contrast, recomputed here from the theme contract.
const contract = JSON.parse(fs.readFileSync('lib/sites/editor/theme-contract.json', 'utf8')).themes.NewWorld
const lum = (hex) => { const n = parseInt(hex.slice(1), 16); const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
const cr = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
for (const [report, tokens] of [[night, contract], [day, { ...contract, ...contract.day }]]) {
  const pairs = ['--th-text', '--th-secondary', '--th-muted'].flatMap((fg) => ['--th-bg', '--th-surface', '--th-raised'].map((bg) => ({ fg, bg, r: cr(tokens[fg], tokens[bg]) }))).sort((a, b) => a.r - b.r)
  const c = report.checks[0], lowest = pairs[0], under = pairs.filter((p) => p.r < 4.5)
  assert.equal(c.measured, `Lowest text pair ${lowest.r.toFixed(2)}:1`, `${report.register}: Contrast measured ${c.measured}, the contract's lowest text pair is ${lowest.r.toFixed(2)}:1`)
  if (under.length) {
    assert.equal(c.result, 'fail', `${report.register}: ${lowest.fg} on ${lowest.bg} is ${lowest.r.toFixed(2)}:1 but Contrast does not fail`)
    assert.ok(c.specimen && c.specimen.fgToken === lowest.fg && c.specimen.bgToken === lowest.bg && c.specimen.fg === tokens[lowest.fg] && c.specimen.bg === tokens[lowest.bg], `${report.register}: the failing pair is not drawn`)
    assert.equal(c.specimen.also.length, under.length - 1, `${report.register}: the other pairs under 4.5:1 are not named`)
  } else assert.ok(!c.specimen, `${report.register}: a passing Contrast draws a failing pair`)
}
assert.equal(day.checks[0].result, 'pass', 'every Day text pair holds 4.5:1 since the owner darkened Day --th-muted to #726C66 (2026-11-30)')
assert.equal(night.checks[0].result, 'pass', 'every Night text pair holds 4.5:1')

// 3. Not checked, summary, exception.
for (const report of [night, day]) {
  const skipped = report.checks.filter((c) => c.result === 'skip')
  assert.deepEqual(skipped.map((c) => c.id), ['height', 'empty-states', 'reset', 'repaint'], `${report.register}: only the browser checks are not checked`)
  for (const c of skipped) assert.ok(c.measured === 'Not checked here' && c.lines[0]?.length > 20, `${report.register}: ${c.name} is not checked without a reason`)
  const n = (r) => report.checks.filter((c) => c.result === r).length
  assert.deepEqual(report.counts, { pass: n('pass'), fail: n('fail'), skip: n('skip') }, `${report.register}: counts do not match the rows`)
  assert.equal(report.tone, n('fail') ? 'danger' : n('skip') ? 'info' : 'success', `${report.register}: tone`)
  assert.ok(report.status.includes(`${n('pass')} passing`) && (!n('fail') || report.status.includes(`${n('fail')} failing`)) && report.status.includes(`${n('skip')} not checked`), `${report.register}: status "${report.status}"`)
  assert.match(report.exception ?? '', /^White button labels on Night Tide measure \d\.\d\d:1/, `${report.register}: the owner's exception is not named with its ratio`)
}
assert.deepEqual(day.headline, ['Six pass,', 'four not checked.'], 'Day headline')
assert.deepEqual(night.headline, ['Six pass,', 'four not checked.'], 'Night headline')

// 4. The rendered body.
const React = await import('react')
const { renderToStaticMarkup } = await import('react-dom/server')
const { NewWorldConformanceReport } = await import(pathToFileURL(path.join(root, 'components/admin/new-world-conformance-report.tsx')).href)
for (const report of [night, day]) {
  const html = renderToStaticMarkup(React.createElement(NewWorldConformanceReport, { report }))
  assert.match(html, /role="table"/, 'no table')
  assert.equal((html.match(/data-check="/g) ?? []).length, 10, 'the table does not draw ten rows')
  assert.equal((html.match(/>Not checked</g) ?? []).length, 4, 'four checks must read Not checked')
  assert.ok(html.includes(`${report.registerLabel} register`), 'the register under test is not named')
  assert.ok(html.includes(report.headline[1]) && html.includes(report.status), 'the summary is not drawn')
  assert.doesNotMatch(html, /—|Midnight/, 'an em dash or the word Midnight')
  if (report.checks[0].specimen) {
    const s = report.checks[0].specimen
    assert.ok(html.includes(`data-specimen="${s.pair}"`) && html.includes(`${s.fgToken}:${s.fg}`) && html.includes(`${s.bgToken}:${s.bg}`) && html.includes(`color:var(${s.fgToken})`), 'the failing pair swatch does not wear the contract tokens')
  } else assert.doesNotMatch(html, /data-specimen=/, `${report.registerLabel} draws a failing pair while Contrast passes`)
}

// 5. The page.
const page = fs.readFileSync('app/(main)/admin/appearance/conformance/page.tsx', 'utf8')
assert.match(page, /requireAdmin\(/, 'the page is no longer staff only')
assert.match(page, /<AdminTemplate[\s\S]*<NewWorldConformanceReport report=\{report\}/, 'the page does not draw the report in the admin template')
assert.match(page, /newWorldConformanceReport\(register\)/, 'the page does not build the report for the register under test')
assert.match(page, /register === 'day'/, 'the page does not read the Day register from the address')
console.log('BLD-214D ok: the New World checks page draws the Conformance screen with live values on Night and Day')
