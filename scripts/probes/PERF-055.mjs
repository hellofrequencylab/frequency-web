// A shared interpreter must re-read each predicate in a fresh realm, preserve
// the result, and attribute all of its process CPU through the original preload.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createProbeLanes, readProgram } from '../lib/probe-lanes.mjs'

const guard = readFileSync('scripts/check-backlog.mjs', 'utf8')
assert.match(guard, /createProbeLanes\(probeEnv\(\)\)/)
assert.match(guard, /applyWorkerCosts\(outcomes, pending, await lanes\.close\(\)\)/)
const env = { ...process.env, NODE_OPTIONS: '--require ' + JSON.stringify(resolve('scripts/backlog-probe-cpu.cjs')) }
const pool = createProbeLanes(env)
try {
  const cmd = 'node -e "const fs=require(\'fs\'); if(!fs.existsSync(\'package.json\')) process.exit(79)"'
  const { args, source } = readProgram(cmd)
  assert.equal(readProgram(cmd + ' && echo wrong'), null)
  assert.equal(readProgram('node -e "require(\'fs\').unlinkSync(\'file\')"'), null)
  assert.equal((await pool.run(0, args, source)).status, 0)
  assert.equal((await pool.run(1, args, source)).status, 0)
  const absent = readProgram(cmd.replace('package.json', 'package.json/absent'))
  assert.equal((await pool.run(2, absent.args, absent.source)).status, 79)
  const costs = await pool.close()
  assert.deepEqual(costs.map(([index]) => index), [0, 1, 2])
  assert.ok(costs.every(([, cpu]) => cpu > 0))
} finally {
  pool.stop()
}
