import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import vm from 'node:vm'

// LIVE-4551. Execute the real deterministic reply and aggregate logic with synthetic signals.
const ts = createRequire(resolve('package.json'))('typescript')
function load(name, deps) {
  const code = ts.transpileModule(readFileSync('lib/ai/vera/' + name + '.ts','utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText
  const out = {}
  new vm.Script('(function(require,exports){' + code + '\n})').runInNewContext()((key) => {
    if (!Object.hasOwn(deps, key)) throw new Error('Unexpected dependency ' + key)
    return deps[key]
  }, out)
  return out
}
const recovery = load('recovery', {})
for (const reason of ['disabled','budget','rate','daily','error']) {
  const r = recovery.recoverChat('How do I move my calendar booking?', reason)
  assert.equal(r.done, false)
  assert.equal(r.proposals.length, 0)
  assert.equal(r.recovery, reason)
  assert.match(r.message, /\/events\/calendar/)
  assert.match(r.message, /\/support/)
}
const { summarizeOutcomes } = load('outcomes', { './recovery': recovery })
const result = summarizeOutcomes(['proposed','refused','helpful','outdated','error'].map(value => ({ props: { result: value } })))
assert.equal(result.confirmed, 0)
for (const key of ['proposals','refused','helpful','issues','recovery']) assert.equal(result[key], 1)
assert.match(readFileSync('lib/ai/vera/turn.ts','utf8'), /return recoverChat\(memberText, reason\)/)
for (const path of ['components/vera/vera-chat.tsx','components/onboarding/vera-lightbox.tsx']) {
  assert.match(readFileSync(path,'utf8'), /VeraFeedback/)
}
console.log('Vera recovery and feedback checks passed')
