import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import vm from 'node:vm'

// LIVE-4576. Run the real redaction, inference and validation code without a model or network.
const ts = createRequire(resolve('package.json'))('typescript')
function load(file, context, imports) {
  const source = readFileSync('lib/flowweb/' + file + '.ts', 'utf8')
  const code = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText
  const exported = {}
  new vm.Script('(function(require,exports){' + code + '\n})').runInNewContext(context)(name => {
    if (!Object.hasOwn(imports, name)) throw new Error('Unexpected import ' + name)
    return imports[name]
  }, exported)
  return exported
}
const core = load('connections', {}, {})
const source = {
  id: 'local-pulse', title: 'Local pulse',
  lines: ['Public events starting in the next 14 days: 2.', 'Check the public calendar before sharing a roundup.'],
}
let availability = 'downloadable', created = 0, destroyed = 0
let text = 'Check the public calendar for a time that works for you.'
const prompts = []
const model = {
  availability: async () => availability,
  create: async () => {
    created++
    return {
      async prompt(input) { prompts.push(input); return text },
      destroy() { destroyed++ },
    }
  },
}
const device = load('connections-device', { isSecureContext: true, LanguageModel: model }, { './connections': core })
const prompt = core.prepareDevicePrompt(source)
const run = (input = source, reviewed = prompt) => device.runDeviceDraft(input, reviewed, new AbortController().signal)
assert.equal((await run()).ok, false)
availability = 'available'
assert.equal((await run({ ...source, id: 'members' })).ok, false)
assert.equal((await run(source, prompt + ' unreviewed content')).ok, false)
assert.equal(created, 0)
const draft = await run()
assert.equal(draft.ok, true)
assert.match(draft.draft, /2 public events/)
assert.deepEqual(prompts, [prompt])
assert.equal(destroyed, 1)
text = '<img> See calendar.'
assert.equal((await run()).ok, false)
assert.equal(destroyed, 2)
assert.match(readFileSync('components/flowweb/connections.tsx', 'utf8'), /runDeviceDraft\(/)
console.log('Device draft needs a reviewed public request and ready model, validates text and releases each session')
