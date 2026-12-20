// Offline execution against a read-only adapter. No service account, external fetch or model.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'

const path = 'lib/flowweb/recipes.ts'
assert.ok(existsSync(path), 'Missing Space recipe runner')
const sid = 'abcfdae7-3f79-40cf-8fb8-a18270799999'
let reads = 0
let unavailable = false

function from(table) {
  let scoped = false
  const query = {
    select() { return this },
    eq(column, value) {
      if (column === (table === 'spaces' ? 'id' : 'space_id')) {
        assert.equal(value, sid)
        scoped = true
      }
      return this
    },
    is() { return this }, not() { return this }, neq() { return this },
    gte() { return this }, gt() { return this }, lt() { return this }, in() { return this },
    or() { return this }, order() { return this }, limit() { return this },
    maybeSingle() { return this },
    then(resolve) {
      assert.equal(scoped, true, 'Unscoped ' + table)
      reads++
      resolve({
        data: table === 'spaces' ? { id: sid, type: 'space', visibility: 'network' } : [],
        count: unavailable ? null : table === 'pages' ? 1 : 0, error: null,
      })
    },
  }
  return query
}

function load(file, deps) {
  const source = readFileSync(file, 'utf8')
  const code = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText
  const context = { exports: {}, require(id) { assert.ok(Object.hasOwn(deps, id), 'Unexpected dependency ' + id); return deps[id] } }
  vm.runInNewContext(code, context)
  return context.exports
}

const { RECIPES, runRecipe } = load(path, {
  'server-only': {},
  './recipes-catalog': load('lib/flowweb/recipes-catalog.ts', {}),
  '@/lib/supabase/admin': { createAdminClient: () => ({ from }) },
  '@/lib/crm/tasks-core': { OPEN_TASK_STATUSES: ['open', 'doing'] },
  '@/lib/spaces/sandbox': { SANDBOX_COLUMN: 'is_sandbox' },
  '@/lib/spaces/analytics': { getSpaceProfileEvidence: async id => {
    assert.equal(id, sid)
    return { profileViews: 4, ctaClicks: 1 }
  } },
  '@/lib/time/zone': {},
})

assert.equal(RECIPES.length, 8)
assert.equal((await runRecipe('', 'today')).ok, false)
assert.equal((await runRecipe(sid, 'unknown')).ok, false)
assert.equal(reads, 0)
for (const recipe of RECIPES) {
  const result = await runRecipe(sid, recipe.id)
  assert.equal(result.ok, true, recipe.id)
  assert.ok(result.lines.length > 0 && result.lines.length <= 8)
  assert.ok(!JSON.stringify(result).includes(sid))
}
unavailable = true
assert.equal((await runRecipe(sid, 'today')).ok, false, 'Unreadable counts cannot report zero')
console.log('LIVE-4569 passed. Eight scoped read-only recipes, missing counts stay unavailable.')
