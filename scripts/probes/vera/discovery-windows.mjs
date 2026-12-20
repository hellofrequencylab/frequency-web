import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import vm from 'node:vm'

// LIVE-4557. Exercise the page limit and host-local date calculation without a service.
const ts = createRequire(resolve('package.json'))('typescript')
const src = name => readFileSync('lib/ai/vera/' + name + '.ts', 'utf8')
const tools = src('read-tools')
assert.match(tools, /eventWindow\(args, now\)/)
assert.ok((tools.match(/collectPages\(/g) ?? []).length >= 2)
const code = ts.transpileModule(src('discovery-windows'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText
const api = {}
new vm.Script('(function(exports){' + code + '\n})').runInNewContext()(api)
const now = new Date('2028-02-28T22:30Z')
const window = api.eventWindow({ date: '2028-02-29', afterHour: 17 }, now)
assert.equal(window.start, '2028-02-29T17:00:00.000Z')
assert.equal(window.end, '2028-03-01T00:00:00.000Z')
assert.equal(api.eventWindow({ date: '2027-02-29' }, now), null)
const calls = []
const rows = await api.collectPages(async (offset, size) => {
  calls.push(offset)
  return { seen: size, matches: offset ? [{ id: 'late' }] : [] }
})
assert.deepEqual(calls, [0, 200, 400])
assert.equal(rows.length, 1)
assert.equal(rows[0].id, 'late')
console.log('LIVE-4557 passed. Host-local windows, bounded paging and deduplication.')
