import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

const read = path => readFileSync(path, 'utf8')
const connected = read('components/sites/editor/website-editor.tsx')
assert.match(connected, /<BuilderShell\b[^>]*onLayout=\{layout\}/, 'the v3 editor must pass the layout action')
const shell = read('components/builder/shell/builder-shell.tsx')
assert.match(shell, /preview=\{state.preview \|\| !!ghost\}/, 'the review is read-only')
assert.match(shell, /veraProposal\?\.context === veraContext/, 'the review must belong to this draft')
const source = ts.transpileModule(read('lib/sites/editor/vera-page-plan.ts'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText
const { reviewPagePlan } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'))
const section = (blockType, toPosition) => ({ kind: 'add', blockType, toPosition })
const menu = ['RoleHero', 'RoleGallery', 'RoleCta']
const valid = [section('RoleHero', 1), section('RoleGallery', 2), section('RoleCta', 3)]
assert.deepEqual(reviewPagePlan({ changes: valid, refused: [] }, menu), [])
for (const changes of [valid.slice(0, 2).concat(section('RoleHero', 3)), [section('RoleHero', 2)], [{ kind: 'accent', accent: 'sky' }]]) {
  assert.ok(reviewPagePlan({ changes, refused: [] }, menu).length)
}
console.log('LIVE-4561 passed. Empty-page composition, structural review and read-only builder wiring.')
