// LIVE-4563. No external calls or test runner required.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import vm from 'node:vm'
const ts = createRequire(resolve('package.json'))('typescript')
const read = file => readFileSync(file, 'utf8')
function pure(file) {
  const code = ts.transpileModule(read(file), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText
  const exports = {}
  new vm.Script(code).runInNewContext({ exports }, { timeout: 2000 })
  return exports
}
const { recoverChat, needsLiveSchedule } = pure('lib/ai/vera/recovery.ts')
assert.match(recoverChat('Help with my bio', 'disabled').message, /settings\/profile/)
assert.equal(needsLiveSchedule('First free slot?'), true)
assert.equal(needsLiveSchedule('Set my availability'), false)
const { columnOffers } = pure('lib/crm/import/vera-review.ts')
const proposed = [{ header: 'First', target: 'email' }]
assert.equal(columnOffers([{ header: 'First', target: 'city', reason: 'manual' }], proposed).size, 0)
assert.equal(columnOffers([{ header: 'First', target: 'city', reason: 'none' }], proposed).get('First'), 'email')
assert.equal(columnOffers([{ header: 'First', target: 'city', reason: 'none' }], [...proposed, ...proposed]).size, 0)
const wizard = read('components/crm/import/import-wizard.tsx')
assert.match(wizard, /onClick=\{\(\) => setColumnTarget\(m.header, offer\)/)
assert.doesNotMatch(wizard.slice(wizard.indexOf('async function askVera'), wizard.indexOf('async function goPreview')), /setMapping\(/)
const spark = read('app/(main)/events/event-spark.tsx')
assert.match(spark, /compareSources && checkedDraft !== draft/)
assert.match(spark, /needsCheck \|\| pending\) return/)
assert.match(spark, /nextDisabled=\{[^}]*needsCheck/)
assert.match(read('lib/events/normalize.ts'), /reviewDifferences: rowsOrNone/)
console.log('Vera review choices passed')
