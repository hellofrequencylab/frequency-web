// LIVE-4555. Check that edits separate signals without storing member input.
import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import vm from 'node:vm'

const local = createRequire(resolve('package.json'))
const ts = local('typescript')
const code = ts.transpileModule(readFileSync('lib/ai/vera/article-review.ts', 'utf8'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText
const core = {}
new vm.Script('(function(require,exports){' + code + '\n})').runInNewContext()(local, core)
const guide = { category: 'start', slug: 'first', title: 'Calendar', body: 'First' }
const amended = { ...guide, body: 'Second' }
const before = core.guideRevision(guide)
const after = core.guideRevision(amended)
assert.notEqual(before, after)
assert.deepEqual([...core.verifiedRevisions([before, before, after], [guide])], [before])
assert.deepEqual([...core.verifiedRevisions(['private text', '/spaces/x'], [guide])], [])
const issues = core.guideIssues([
  { props: { result: 'incorrect', guides: [before, before] } },
  { props: { result: 'outdated', guides: [after] } },
  { props: { result: 'incorrect', guides: ['private text'] } },
  { props: { result: 'helpful', guides: [before] } },
], [amended])
assert.equal(issues.length, 2)
assert.equal(issues.filter(row => row.current).length, 1)
assert.ok(issues.every(row => row.count === 1))
assert.ok(!JSON.stringify(issues).includes('private text'))
for (const path of ['components/vera/vera-chat.tsx','components/onboarding/vera-lightbox.tsx']) {
  assert.match(readFileSync(path, 'utf8'), /guides=\{m.feedbackGuides\}/)
}
assert.match(readFileSync('app/onboarding/vera-actions.ts', 'utf8'), /sendVeraCorrection/)
console.log('LIVE-4555 verified distinct guide revisions and scoped correction entry points')
