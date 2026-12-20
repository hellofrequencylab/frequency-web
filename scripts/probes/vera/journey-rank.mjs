import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import vm from 'node:vm'

// LIVE-4565. Exercise real Journey writes with a single-row fixture. No provider or database.
const ts = createRequire(resolve('package.json'))('typescript')
const code = ts.transpileModule(readFileSync('lib/journey-plans.ts', 'utf8'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText
const row = { id: 'journey', official: false, status: 'pending', visibility: 'public', ranked_eligible: true }
let refuse = false
const db = {
  from(table) {
    assert.equal(table, 'journey_plans')
    let patch, matches = true
    return {
      select() { return this },
      update(change) { patch = change; return this },
      eq(key, expected) {
        const value = key === 'vera_review->>requestId' ? row.vera_review?.requestId : row[key]
        matches &&= value === expected
        return this
      },
      in(key, allowed) { matches &&= allowed.includes(row[key]); return this },
      async maybeSingle() {
        if (!matches || refuse) return { data: null, error: null }
        Object.assign(row, patch)
        return { data: { ...row }, error: null }
      },
    }
  },
}
const plans = {}
new vm.Script('(function(require,exports){' + code + '\n})').runInNewContext({ crypto })(
  key => key === '@/lib/supabase/admin' ? { createAdminClient: () => db } : {}, plans,
)
const begin = () => plans.beginVeraReview(row.id)
const apply = async (ticket, status = 'approved') => (await plans.applyVeraReview(row.id, {
  status, reviewedAt: '2026-12-20T00:00:00Z', score: status === 'approved' ? 85 : 0, feedback: [],
}, ticket)).ok
row.official = true
assert.equal((await plans.publishPlan(row.id)).ok, true)
assert.equal(row.ranked_eligible, true)
row.official = false
assert.equal((await plans.publishPlan(row.id)).ok, true)
assert.equal(row.ranked_eligible, false)
assert.equal((await plans.getVeraReview(row.id)).status, 'pending')
row.ranked_eligible = true
const first = await begin()
assert.ok(first)
assert.equal(row.ranked_eligible, false)
const next = await begin()
assert.ok(next)
assert.equal(await apply({ ...first, revision: next.revision }), false)
assert.equal(await apply(next), true)
assert.equal(row.ranked_eligible, true)
assert.equal((await plans.getVeraReview(row.id)).status, 'approved')
assert.equal(await apply(next, 'rejected'), false)
row.ranked_eligible = false
assert.equal(await plans.getVeraReview(row.id), null)
for (const status of ['pending', 'rejected']) {
  assert.equal(await apply(await begin(), status), true)
  assert.equal(row.ranked_eligible, false)
}
for (const change of [{ visibility: 'private' }, { official: true }, { status: 'rejected' }, { updated_at: 'new revision' }]) {
  const ticket = await begin()
  const saved = { ...row }
  Object.assign(row, change)
  assert.equal(await apply(ticket), false)
  if (!change.updated_at) assert.equal(await begin(), null)
  assert.equal(row.ranked_eligible, false)
  Object.assign(row, saved)
}
const last = await begin()
refuse = true
assert.equal(await apply(last), false)
assert.equal(row.ranked_eligible, false)
console.log('Vera rank receipts, concurrent reviews, revision, privacy, official and moderation checks passed')
