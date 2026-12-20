// Offline behavior check for the reader and writer. No database, provider or account needed.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import vm from 'node:vm'

const source = readFileSync('lib/vera-dispatch.ts', 'utf8')
const ast = ts.createSourceFile('dispatch.ts', source, ts.ScriptTarget.Latest, true)
const functions = ast.statements.filter(n => ts.isFunctionDeclaration(n) && ['saveSessionDispatch', 'fromRow', 'listDispatches'].includes(n.name?.text))
const code = ts.transpileModule(functions.map(f => f.getText(ast)).join('\n'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
let row
let cursor
let failed = false
const db = () => ({ from(table) {
  assert.equal(table, 'vera_dispatches')
  return {
    async upsert(data, policy) {
      assert.equal(policy.onConflict, 'profile_id,day')
      assert.equal(policy.ignoreDuplicates, true)
      row ??= data
      return { error: null }
    },
    select() { return this },
    eq(k, v) { assert.equal(k, 'profile_id'); assert.equal(v, 'me'); return this },
    order(k, o) { assert.equal(k, 'day'); assert.equal(o.ascending, false); return this },
    lt(k, v) { assert.equal(k, 'day'); cursor = v; return this },
    limit(n) { return failed ? { data: null, error: true } : { data: [row].slice(0, n), error: null } },
  }
} })
const context = { exports: {}, db, dispatchDay: () => '2026-12-20' }
vm.runInNewContext(code, context)
const { saveSessionDispatch, listDispatches } = context.exports
assert.equal(typeof saveSessionDispatch, 'function', 'Ordinary session reveals need an archive writer')
await saveSessionDispatch('me', { copy: 'Nice walk. Next step.', actionHref: '/practices', actionLabel: 'See your practices' }, 'Nice walk.')
await saveSessionDispatch('me', { copy: 'Logged. Second step.' }, 'Logged.')
assert.equal(row.copy, 'Next step.')
assert.equal(row.profile_id, 'me')
assert.equal(row.day, '2026-12-20')
assert.equal((await listDispatches('me'))[0].copy, 'Nice walk. Next step.')
row = { kind: 'steady', copy: 'See you tomorrow.', day: '2026-12-18', payload: null }
assert.equal((await listDispatches('me', 31, '2026-12-19'))[0].copy, row.copy)
assert.equal(cursor, '2026-12-19')
failed = true
await assert.rejects(listDispatches('me'), /archive unavailable/)
assert.match(readFileSync('app/(main)/on-air/actions.ts', 'utf8'), /await saveSessionDispatch\(profileId, dispatch,/)
console.log('LIVE-4566 passed. Ordinary session archive and neutral daily replay.')
