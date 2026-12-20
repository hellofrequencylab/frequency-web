import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

const read = path => readFileSync(path, 'utf8')
const shell = read('components/builder/shell/builder-shell.tsx')
assert.ok(shell.includes('<VeraAuthoring'), 'Vera must offer the native authoring controls')
assert.ok(shell.includes('authorReview') && shell.includes('!!ghost'), 'show a read-only preview')
const code = ts.transpileModule(read('lib/sites/editor/vera-authoring.ts'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText
const { outlineFromWords } = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'))
const words = { title: 'My heading', lead: 'My intro', story: 'One\nTwo', invite: 'Join', button: 'Learn', page: 'work', css: 'bad' }
const options = { first: true, destinations: ['work'] }
for (const layout of ['theme', 'quiet', 'bold']) {
  const result = outlineFromWords(words, layout, options)
  assert.deepEqual(result.sections.map(s => s.role), ['hero', 'story', 'cta'])
  assert.deepEqual(result.sections[1].props.items, [{ text: 'One' }, { text: 'Two' }])
  assert.equal(result.sections[0].props.title, words.title)
  assert.equal(result.sections[2].props.primaryHref, '~/work')
  assert.ok(!JSON.stringify(result).includes('bad'))
}
for (const patch of [{ title: ' ' }, { page: 'other' }, { button: '' }, { story: 'x'.repeat(321) }]) {
  assert.ok(outlineFromWords({ ...words, ...patch }, 'quiet', options).error)
}
console.log('LIVE-4568 passed. Author words, local layout alternatives, scoped destinations and preview.')
