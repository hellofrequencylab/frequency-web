import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { expect, it } from 'vitest'
import { compilerArgs } from './lib/compiler-startup-args.mjs'

const source = "import ts from 'typescript'"
const flags = ['--import', './scripts/lib/compiler-startup.mjs']

it('selects only a standalone default import on a supported runtime', () => {
  const args = ['scripts/probes/graph.mjs', 'case-3']
  const supported = ['22.23.4', '22.24.0'].includes(process.versions.node) &&
    !/--(?:import|(?:experimental-)?loader|preserve-symlinks)\b/.test(process.env.NODE_OPTIONS ?? '')
  expect(compilerArgs(args, source)).toEqual(supported ? [...flags, ...args] : args)
  for (const invalid of [null, [], ['scripts/../file.mjs'], ['-e', source], ['--import', ...args], ['scripts/file.mjs', '$value']]) {
    expect(compilerArgs(invalid, source)).toBe(invalid)
  }
  for (const other of [
    undefined, 'invalid!', '//' + source, 'import("typescript")', 'import * as ts from "typescript"',
    "import {transpileModule} from 'typescript'", source + "; import { fork } from 'node:child_process'",
    source + '; console.log(process.execArgv)',
  ]) expect(compilerArgs(args, other)).toBe(args)
})

function execute(file: string, optimized: boolean) {
  const result = spawnSync(process.execPath, [...(optimized ? flags : []), file], {
    encoding: 'utf8', timeout: 15_000,
  })
  expect(result.error).toBeUndefined()
  expect(result.signal).toBeNull()
  expect(result.status, result.stderr).toBe(0)
  return result.stdout
}

it('preserves the native namespace, shared CJS instance, compiler output and subsequent loader hooks', () => {
  const dir = mkdtempSync(join(tmpdir(), 'compiler-identity-'))
  try {
    symlinkSync(resolve('node_modules'), join(dir, 'node_modules'), 'junction')
    const entry = join(dir, 'entry.mjs')
    writeFileSync(entry, `
      import ts from 'typescript'
      import assert from 'node:assert/strict'
      import { createRequire, registerHooks } from 'node:module'
      const ns = await import('typescript')
      const common = createRequire(import.meta.url)('typescript')
      assert.equal(common, ts)
      assert.equal(ns.default, ts)
      for (const key of Object.keys(ns)) if (key !== 'default') assert.equal(ns[key], common[key])
      const hook = registerHooks({
        resolve(spec, ctx, next) {
          if (spec === 'fixture:after') return { shortCircuit: true, url: 'data:text/javascript,export default 23' }
          return next(spec, ctx)
        },
      })
      assert.equal((await import('fixture:after')).default, 23)
      hook.deregister()
      const output = ts.transpileModule('const item: string = "yes"', {}).outputText
      console.log(JSON.stringify([import.meta.resolve('typescript'), Object.keys(ns), output]))
    `)
    expect(execute(entry, true)).toBe(execute(entry, false))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}, 35_000)

it('leaves a different package resolved from the entry untouched', () => {
  const dir = mkdtempSync(join(tmpdir(), 'compiler-other-'))
  try {
    const pkg = join(dir, 'node_modules/typescript')
    mkdirSync(pkg, { recursive: true })
    writeFileSync(join(pkg, 'index.js'), 'exports.value = 37')
    const entry = join(dir, 'entry.mjs')
    writeFileSync(entry, source + '; console.log(ts.value)')
    expect(execute(entry, true)).toBe('37\n')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
