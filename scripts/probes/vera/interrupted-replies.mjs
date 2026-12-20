import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import vm from 'node:vm'

// LIVE-4553. Run the client against synthetic response streams. No server or model.
const ts = createRequire(resolve('package.json'))('typescript')
const source = readFileSync('components/vera/vera-stream.ts', 'utf8')
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
})
let replay = 0
let data
const exports = {}
vm.runInNewContext(outputText, {
  exports, TextDecoder, fetch: async () => new Response(data),
  require(name) {
    if (name === '@/lib/ai/vera/recovery') return { recoverChat: (_, recovery) => ({ recovery, proposals: [] }) }
    if (name === '@/app/onboarding/vera-actions') return { conciergeTurn: async () => { replay++ } }
    throw new Error('Unexpected dependency ' + name)
  },
})
const ask = () => exports.streamConciergeTurn('chat', 'Find an event', [], { onDelta() {}, incomplete: 'recover' })
for (data of ['', '{"t":"delta","text":"Half","round":0}', '{"t":"final","message":"Damaged"}']) {
  const reply = await ask()
  assert.equal(reply?.recovery, 'error')
  assert.equal(reply.proposals.length, 0)
}
data = JSON.stringify({ t: 'final', message: 'Complete', stage: 'chat', done: false, proposals: [], suggestions: [] })
assert.equal((await ask()).message, 'Complete')
assert.equal(replay, 0)
for (const file of ['components/vera/vera-chat.tsx', 'components/onboarding/vera-lightbox.tsx']) {
  assert.match(readFileSync(file, 'utf8'), /incomplete: 'recover'/)
}
console.log('Vera interrupted and complete replies passed')
