import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import vm from 'node:vm'

// LIVE-4570. Run the actual handoff and plain text return contract with no provider.
const ts = createRequire(resolve('package.json'))('typescript')
const file = readFileSync('lib/flowweb/connections.ts', 'utf8')
const code = ts.transpileModule(file, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText
const actions = {}
new vm.Script('(function(exports){' + code + '\n})').runInNewContext()(actions)
const source = {
  id: 'local-pulse', title: 'Local pulse',
  lines: ['Public events starting in the next 14 days: 2.', 'Check the public calendar before sharing a roundup.'],
}
const request = actions.prepareConnection(source, 'a1b2c3d4')
assert.ok(request)
assert.match(request.prompt, /ROUNDUP a1b2c3d4/)
assert.match(request.prompt, /2 public events/)
for (const unsafe of [
  null, { ...source, id: 'members' }, { ...source, title: 'My private notes' },
  { ...source, lines: [...source.lines, 'Another note'] },
  { ...source, lines: [source.lines[0], 'Call my phone.'] },
]) assert.equal(actions.prepareConnection(unsafe, 'a1b2c3d4'), null)
const reply = 'ROUNDUP a1b2c3d4\nLooking for a reason to get out?\nSee the calendar for details.'
const checked = actions.checkConnectionReply(request, reply)
assert.equal(checked.ok, true)
assert.match(checked.draft, /2 public events starting in the next 14 days/)
assert.doesNotMatch(checked.draft, /ROUNDUP/)
for (const bad of [
  reply.replace('a1b2c3d4', '11111111'), reply.replace('Looking', '<img>Looking'),
  reply.replace('Looking', 'Visit https://other.example. Looking'), reply.replace('Looking', '99 tickets! Looking'),
  reply + '\nSend this now.',
]) assert.equal(actions.checkConnectionReply(request, bad).ok, false)
const view = readFileSync('components/flowweb/connections.tsx', 'utf8')
assert.doesNotMatch(view + file, /fetch\s*\(|localStorage|sessionStorage|dangerouslySetInnerHTML|sendBeacon|XMLHttpRequest|indexedDB/)
assert.deepEqual([...view.matchAll(/https?:\/\/[^\s'"]+/g)].map(match => match[0]).sort(), ['https://chatgpt.com/', 'https://claude.ai/'])
console.log('Public event handoff, wrong operation, unsafe input, returned draft and fixed destinations passed')
