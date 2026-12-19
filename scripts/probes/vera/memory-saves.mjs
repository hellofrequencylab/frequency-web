import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import vm from 'node:vm'

// LIVE-4552. Exercise real memory operations with no database, provider or test runner.
const ts = createRequire(resolve('package.json'))('typescript')
const code = ts.transpileModule(readFileSync('lib/ai/memory.ts', 'utf8'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText
let failRead = false, consent = true, count = 1, writes = 0
const db = {
  from(table) { assert.equal(table, 'ai_member_context'); return this },
  select() { return this },
  eq(key, id) { assert.equal(key, 'profile_id'); assert.equal(id, 'fixture'); return this },
  async maybeSingle() { return { data: null, error: failRead ? {} : null } },
  async upsert(row, opts) {
    writes++
    assert.equal(row.profile_id, 'fixture')
    assert.equal(opts.count, 'exact')
    assert.equal(opts.ignoreDuplicates, true)
    return { count, error: null }
  },
}
const memory = {}
new vm.Script('(function(require,exports){' + code + '\n})').runInNewContext()((key) => {
  if (key === '@/lib/supabase/admin') return { createAdminClient: () => db }
  if (key === '@/lib/consent/consent') return { hasConsent: async () => consent }
  throw new Error('Unexpected dependency ' + key)
}, memory)
const save = async () => (await memory.rememberFacts('fixture', { goals: ['ceramics'] })).ok
assert.equal(await save(), true)
assert.equal(writes, 1)
count = 0
assert.equal(await save(), false)
count = null
assert.equal(await save(), false)
failRead = true
assert.equal(await save(), false)
failRead = false
consent = false
assert.equal(await save(), false)
assert.equal(writes, 3)
const goals = Array.from({ length: 25 }, (_, i) => String(i))
assert.ok(memory.mergeFacts({ goals }, { goals: ['today'] }).goals.includes('today'))
assert.match(readFileSync('lib/ai/memory-summary.ts','utf8'), /if \(!saved\.ok\)[\s\S]*continue[\s\S]*result\.compressed \+= 1/)
assert.match(readFileSync('components/settings/vera-memory-panel.tsx', 'utf8'), /manageMyMemory\(change\)/)
console.log('Vera memory receipts, capacity, failed reads, consent and summary checks passed')
