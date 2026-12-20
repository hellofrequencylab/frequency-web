// LIVE-4564. Exercise the queue, revision check and provider boundary in memory.
// No Supabase credentials, SDK calls, real member records or provider requests.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import vm from 'node:vm'

const ts = createRequire(resolve('package.json'))('typescript')
function load(file, dependencies) {
  const code = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText
  const exports = {}
  new vm.Script('(function(require,exports){' + code + '\n})', { filename: file }).runInNewContext()(key => {
    assert.ok(Object.hasOwn(dependencies, key), 'Unexpected import ' + key)
    return dependencies[key]
  }, exports)
  return exports
}
const row = { profile_id: 'fixture', updated_at: '2026-12-20T00:00:00Z', interaction_count: 50,
  summary: null, milestones: {}, facts: { goals: ['illustration'] } }
let stage, present, calls
const consent = { hasConsent: async (_, scope, capture) => {
  assert.equal(scope, 'ai_memory')
  capture?.('original')
  return true
} }
const storage = { from(table) { assert.equal(table, 'ai_member_context'); return this },
  select() { return this }, order() { return this }, eq() { return this },
  async limit() { return { data: [row] } },
  async maybeSingle() { return { data: present ? row : null } },
  update() { calls.push('write'); return { eq() { return this }, async select() { return { data: [row] } } } },
}
const memory = load('lib/ai/memory.ts', {
  '@/lib/supabase/admin': { createAdminClient: () => storage }, '@/lib/consent/consent': consent,
})
const client = { aiEnabled: () => true, getAnthropic: () => ({ messages: {
  async countTokens() { calls.push('quote'); return { input_tokens: 5 } },
  async create() { calls.push('generate'); return { usage: { input_tokens: 5, output_tokens: 5 }, content: [] } },
} }) }
const usage = { aiAvailable: async () => { if (stage === 'queued') present = false; return true }, featureOverBudget: async () => false }
const complete = load('lib/ai/complete.ts', {
  'node:crypto': {}, '@/lib/log': {}, './usage': usage, './client': client, './models': { MODELS: { haiku: 'fixture' } },
  './budget': { estimateCostUsd: () => 1 },
  './accounting': {
    reserveAiAttempt: async () => { if (stage === 'reserved') present = false; return 'test' },
    settleAiAttempt: async (_, __, cost) => calls.push('settle ' + cost),
  },
})
const summary = load('lib/ai/memory-summary.ts', {
  './complete': complete, './memory': memory, './client': client, './usage': usage, '@/lib/consent/consent': consent,
})
for (const [when, expected] of [
  ['unchanged', ['quote', 'generate', 'settle 1', 'write']],
  ['queued', []],
  ['reserved', ['quote', 'settle 0']],
]) {
  stage = when
  present = true
  calls = []
  const result = await summary.summarizeVeraMemory()
  assert.deepEqual(calls, expected, when)
  assert.equal(result.compressed, when === 'unchanged' ? 1 : 0)
}
console.log('Queued erasure blocks quoting, later erasure cancels generation, current memory still summarizes.')
