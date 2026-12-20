// LIVE-4554. A late first write cannot adopt a newer generation after consent
// changes. Exercise the production save path against an inert guarded store.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import vm from 'node:vm'

const ts = createRequire(resolve('package.json'))('typescript')
let epoch = 'before'
let stored = null
const db = {
  from(table) { assert.equal(table, 'ai_member_context'); return this },
  select() { return this },
  eq() { return this },
  async maybeSingle() { epoch = 'after'; return { data: null } },
  async upsert(row) {
    if (row.write_epoch !== epoch) return { error: { code: '40001' } }
    stored = row.facts
    return { count: 1 }
  },
}
const memory = {}
const code = ts.transpileModule(readFileSync('lib/ai/memory.ts', 'utf8'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText
new vm.Script('(function(require,exports){' + code + '\n})').runInNewContext()((key) => {
  if (key === '@/lib/supabase/admin') return { createAdminClient: () => db }
  if (key === '@/lib/consent/consent') return { hasConsent: async (_, scope, capture) => {
    assert.equal(scope, 'ai_memory')
    capture?.(epoch)
    return true
  } }
  throw new Error('Unexpected dependency ' + key)
}, memory)
const save = () => memory.rememberFacts('fixture', { goals: ['writing'] })
assert.equal((await save()).ok, false)
assert.equal(stored, null)
assert.equal((await save()).ok, true, 'a fresh save must carry the new write generation')
assert.equal(stored.goals[0], 'writing')
const migration = readFileSync('supabase/migrations/20270350400000_vera_memory_consent.sql', 'utf8')
for (const expression of [/after insert or update or delete on public.ai_member_context/i,
  /before insert on public.consent_records/i, /pg_advisory_xact_lock/i,
  /new.write_epoch is distinct from/i]) assert.match(migration, expression)
console.log('Vera rejects stale first saves and permits a new save after re-enablement.')
