// Offline operator thresholds, damaged accounting inputs and member copy.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'

const read = (file) => readFileSync(file, 'utf8')
const folder = 'app/(main)/admin/ai/'
const view = read(folder + 'ai-controls-view.tsx')
const source = [folder + 'load-ai.ts', folder + 'ai-controls-view.tsx'].flatMap((file) => {
  const ast = ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, true)
  return ast.statements.filter(n => ts.isFunctionDeclaration(n) && ['readAmount', 'tokenCount', 'spendLevel'].includes(n.name?.text))
    .map(n => n.getText(ast))
}).join('\n')
const context = {}
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, context)
assert.equal(typeof context.spendLevel, 'function', 'No threshold display for funds already committed')
for (const [value, level] of [[0, 0], [6.999, 0], [7, 70], [9, 90], [10, 100], [11, 100]]) {
  assert.equal(context.spendLevel(value, 10), level)
}
for (const invalid of [null, '', ' ', false, {}, [], 'NaN', -1]) {
  assert.throws(() => context.readAmount(invalid))
  assert.throws(() => context.tokenCount(invalid))
}
assert.equal(context.readAmount('0.00003'), 0.00003)
assert.equal(context.tokenCount('0'), 0)
assert.throws(() => context.tokenCount(0.5))
assert.match(view, /GLOBAL_DAILY_CAP_USD/)
assert.match(view, /Cache data for/)
assert.doesNotMatch(read('components/vera/vera-chat.tsx'), /Vera without limits/)
assert.match(read('lib/pricing/member-pricing.ts'), /Personal Vera chat/)
console.log('LIVE-4567 passed. Spend thresholds, accounting inputs, cache coverage and Vera limits.')
