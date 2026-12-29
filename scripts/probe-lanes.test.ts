import { expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { applyWorkerCosts, createProbeLanes, readProgram, reconcileContextCpu, sameNodeRuntime } from './lib/probe-lanes.mjs'

const env = {
  ...process.env,
  NODE_OPTIONS: '--require ' + JSON.stringify(resolve('scripts/backlog-probe-cpu.cjs')),
}
const command = (source: string) => 'node -e \'const fs=require("node:fs");' + source + '\''
const run = (pool: ReturnType<typeof createProbeLanes>, index: number, cmd: string) => {
  const program = readProgram(cmd)
  if (!program) throw Error('Unexpected fallback for ' + cmd)
  return pool.run(index, program.args, program.source)
}

it('falls back for shell expansions, multiple commands and unrecognized Node semantics', () => {
  for (const value of [
    'process.exit(0); process.exit(1)', 'if (fs.existsSync("x")) process.exit(0)',
    'process.exitCode=1', 'process.on("exit", ()=>{})', 'process.env.X', 'process.argv[2]',
    'try {fs.readFileSync("foo","utf8")} catch {}', 'fs.readFileSync(3,"utf8")',
    'fs.readFileSync("x",{flag:"w"})', 'fs.writeFileSync("x","y")', 'fs?.existsSync("a")',
    'fs.readdirSync("x",{withFileTypes:true})', 'fs["read"+"dirSync"]("x")',
    'typeof document', 'import("node:fs")', 'const t=globalThis', 'const f = fs.readFileSync',
    'const r=[];r["con"+"structor"]', 'const f=()=>process.exit(0); f()',
    'const c=require("child_process")', 'Promise.resolve()', 'var x=1',
  ]) expect(readProgram(command(value)), value).toBeNull()
  for (const token of ['$HOME', '$(date)', '$1', '$?', '$$', '\x60date\x60', 'a" && echo "b']) {
    expect(readProgram('node -e "require(\'fs\').existsSync(\'' + token + '\')"')).toBeNull()
  }
  expect(readProgram(command('fs.existsSync("file")') + ' || exit 79')).toBeNull()
})

it('matches standalone Node status and errors for both quote styles and real exits', async () => {
  const pool = createProbeLanes(env)
  const commands = [
    command('console.error("fresh");process.exit(fs.existsSync("package.json")?0:1)'),
    'node -e "const f=require(\'fs\');if(!/\\w+$/g.test(\'foo\'))process.exit(1)"',
    command('console.error("wrong"); process.exit(1)'),
    command('process.exit(2)'), command('process.exit(79)'), command('process.exit(127)'),
    command('const names=fs.readdirSync("scripts").filter(x=>x.endsWith(".ts"));if(!(names instanceof Array))process.exit(1)'),
    command('process.exit(0)'),
  ]
  try {
    for (const [index, cmd] of commands.entries()) {
      const actual = spawnSync(cmd, { shell: true, encoding: 'utf8' })
      expect(await run(pool, index, cmd)).toMatchObject({ status: actual.status, signal: actual.signal, stderr: actual.stderr })
    }
    const costs = await pool.close()
    expect(costs).toHaveLength(commands.length)
    expect(costs.every(([, cpu]: [number, number]) => cpu > 0)).toBe(true)
  } finally { pool.stop() }
})

it('rereads module and data, isolates globals, resolves file URLs and checks only direct argv reads', async () => {
  const dir = mkdtempSync('scripts/probe-sample-')
  const file = dir + '/job.mjs'
  const cmd = 'node ' + file + ' check'
  const data = dir + '/name #1.txt'
  const pool = createProbeLanes(env)
  try {
    writeFileSync(data, 'one')
    const prelude = 'import { readFileSync } from "node:fs";import assert from "node:assert/strict";'
    const read = 'const value=readFileSync(new URL("./name%20%231.txt",import.meta.url),"utf8");'
    writeFileSync(file, prelude + read + 'assert.equal(process.argv[2],"check");console.error(value)')
    expect(await run(pool, 0, cmd)).toMatchObject({ status: 0, stderr: 'one\n' })
    writeFileSync(data, 'two')
    expect(await run(pool, 1, cmd)).toMatchObject({ status: 0, stderr: 'two\n' })
    writeFileSync(file, prelude + read + 'console.error("changed");process.exit(1)')
    expect(await run(pool, 2, cmd)).toMatchObject({ status: 1, stderr: 'changed\n' })
    writeFileSync(file, prelude + 'console.log(process.argv[1])')
    expect(readProgram(cmd)).toBeNull()
    expect(await pool.close()).toHaveLength(3)
  } finally {
    pool.stop()
    rmSync(dir, { recursive: true, force: true })
  }
})

it('reconciles startup, jobs and teardown exactly once and rejects gaps', () => {
  const samples = 'context-cpu 4.5\ncontext-cpu 9.25\nprobe-cpu 11.5\n'
  const jobs = [{ cpu: 5 }, { cpu: 10 }]
  expect(reconcileContextCpu(samples, jobs, false)).toEqual([5, 6.5])
  expect(reconcileContextCpu('context-cpu 4.5\nprobe-cpu 7\n', jobs, true)).toEqual([5,2])
  expect(() => reconcileContextCpu(samples, jobs, true)).toThrow()
  expect(() => reconcileContextCpu(samples.replace('9.25','3'), jobs, false)).toThrow()
  expect(() => applyWorkerCosts([{}], new Set([0,1]), [[0,5]])).toThrow()
  expect(() => applyWorkerCosts([{}], new Set([0]), [[0,5],[0,5]])).toThrow()
})

it('fails closed for missing CPU, exceptions and timeouts', async () => {
  const hung = createProbeLanes(env, 200)
  const missing = createProbeLanes({ ...env, NODE_OPTIONS: '' })
  const crashed = createProbeLanes(env)
  try {
    await expect(run(hung, 0, command('while(true){}'))).rejects.toThrow(/timed out/)
    await run(missing, 0, command('fs.existsSync("file")'))
    await expect(missing.close()).rejects.toThrow(/CPU total/)
    await expect(run(crashed, 0, command('throw Error("failure")'))).rejects.toThrow(/Unexpected context exit/)
    await expect(crashed.close()).rejects.toThrow(/Unexpected context exit/)
  } finally { hung.stop(); missing.stop(); crashed.stop() }
})

it('admits only known immutable action maps with a literal script argument', async () => {
  const dir = mkdtempSync('scripts/probe-actions-')
  const file = dir + '/multi.mjs'
  const cmd = 'node ' + file + ' go'
  const prelude = 'import { existsSync } from "node:fs";'
  const table = 'const checks={go:()=>existsSync("package.json"),other:()=>false};'
  const pick = 'const id=process.argv[2];const run=checks[id];if(!run)process.exit(2);if(!run())process.exit(1)'
  const pool = createProbeLanes(env)
  try {
    writeFileSync(file, prelude + table + pick)
    expect(await run(pool, 0, cmd)).toMatchObject({status: 0})
    expect(await run(pool, 1, 'node ' + file + ' other')).toMatchObject({status: 1})
    expect(await pool.close()).toHaveLength(2)
    for (const key of ['unknown','constructor','toString','__proto__','go other']) {
      expect(readProgram('node ' + file + ' ' + key)).toBeNull()
    }
    for (const program of [
      table + 'const alias=checks;' + pick, table + 'checks.go=()=>true;' + pick,
      table + pick.replace('argv[2]','argv[3]'), table + pick.replace('const id','let id'),
      'const checks={go:()=>true,go:()=>false};' + pick,
      'const checks={go:()=>true,evil:()=>process.env};' + pick,
      'const checks={go:()=>true,evil:async()=>true};' + pick,
    ]) {
      writeFileSync(file, prelude + program)
      expect(readProgram(cmd), program).toBeNull()
    }
  } finally {
    pool.stop()
    rmSync(dir, { recursive: true, force: true })
  }
})

it('allows only a plain inherited heap limit, rejecting missing runtimes and custom startup hooks', () => {
  try {
    vi.stubEnv('NODE_OPTIONS', '--max-old-space-size=6144')
    vi.stubEnv('PATH', resolve(process.execPath, '..'))
    expect(sameNodeRuntime()).toBe(process.platform !== 'win32' && process.versions.node.startsWith('22.'))
    vi.stubEnv('NODE_OPTIONS', '--max-old-space-size=6144 --require ./hook.cjs')
    expect(sameNodeRuntime()).toBe(false)
    vi.stubEnv('NODE_OPTIONS', '')
    vi.stubEnv('PATH', '/missing-freq-binaries')
    expect(sameNodeRuntime()).toBe(false)
  } finally { vi.unstubAllEnvs() }
})
