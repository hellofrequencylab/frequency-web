import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compilerArgs } from '../lib/compiler-startup-args.mjs'
import { directNodeArgs } from '../lib/direct-node.mjs'

const file = 'scripts/probes/builder/sample.mjs'
const args = directNodeArgs('node ' + file)
assert.ok(!args || args.length === 1 && args[0] === file)
assert.equal(directNodeArgs('node ' + file + ' || exit 0'), null)
const imports = "import ts from 'typescript'; import { JSDOM } from 'jsdom'"
const input = [file]
assert.equal(compilerArgs(input, imports + '; process.execArgv'), input)
assert.equal(compilerArgs(input, imports + '; import "node:child_process"'), input)
if (process.versions.node === '22.23.4' &&
    !/--(?:import|(?:experimental-)?loader|preserve-symlinks)\b/.test(process.env.NODE_OPTIONS ?? '')) {
  assert.ok(compilerArgs(input, imports).includes('./scripts/lib/compiler-startup.mjs'))
}
const runner = readFileSync('scripts/check-backlog.mjs', 'utf8')
assert.match(runner, /compilerQueues\(toProbe, commandPlan\)/)
assert.match(runner, /BACKLOG_TRANSFORM_DIR/)
