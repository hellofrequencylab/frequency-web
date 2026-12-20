// Exercise the unseeded Space path without a provider, Supabase or file writes.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'
const path = 'app/(main)/spaces/[slug]/settings/profile/actions.ts'
const ast = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true)
const fn = ast.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === 'reseedSpaceBlockCopy')
const code = ts.transpileModule(fn.getText(ast), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
let allowed = false, reads = 0
const context = {
  exports: {},
  getCallerProfile: async () => ({ id: 'writer' }),
  getVisibleSpaceBySlug: async () => ({ id: 'space' }),
  resolveSpaceManageAccess: async () => ({ canManage: allowed }),
  getIntakeBySpaceId: async () => { reads++; return null },
  fieldsForBlock: id => id === 'text' ? [{ key: 'body', type: 'textarea' }] : [],
  fallbackBlockCoaching: fields => fields.map(() => ({ question: 'Who is this for?' })),
  safeWritingQuestions: value => value.questions,
  reseedBlockCopy: () => assert.fail('An unseeded Space must not spend on a provider'),
}
vm.runInNewContext(code, context)
const ask = id => context.exports.reseedSpaceBlockCopy('slug', id, { body: 'Owner words' })
assert.match((await ask('text')).error, /permission/)
assert.equal(reads, 0)
allowed = true
assert.deepEqual(JSON.parse(JSON.stringify(await ask('text'))), { questions: ['Who is this for?'] })
assert.ok((await ask('unknown')).error)
const shell = readFileSync('components/builder/shell/builder-shell.tsx', 'utf8')
assert.match(shell, /<TuneRail[^>]*?onPropose=\{onPropose\}/)
assert.match(readFileSync('components/sites/editor/shell.tsx', 'utf8'), /coachReply\?\.context === coachContext/)
console.log('LIVE-4562 passed. Unseeded Space prompts, access checks and website wiring.')
