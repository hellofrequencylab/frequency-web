import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { expect, it } from 'vitest'
import { compilerArgs } from './lib/compiler-startup-args.mjs'

it('shares only exact clean editor transforms, re-evaluates modules and rejects damaged artifacts', () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'editor-transform-')))
  const dir = join(root, 'artifacts')
  const loader = resolve('scripts/lib/compiler-startup.mjs')
  const supported = ['22.23.4', '22.24.0'].includes(process.versions.node) && !!process.getuid
  try {
    mkdirSync(dir, { mode: 0o700 })
    symlinkSync(resolve('node_modules'), join(root, 'node_modules'), 'junction')
    const builder = join(root, 'scripts/probes/builder')
    mkdirSync(builder, { recursive: true })
    const entry = join(builder, 'trial.mjs')
    const other = join(root, 'trial.mjs')
    const program = `
      import assert from 'node:assert/strict'
      import { createRequire } from 'node:module'
      import { resolve } from 'node:path'
      import ts from 'typescript'
      const common = createRequire(import.meta.url)('typescript')
      assert.equal(ts, common)
      assert.equal((await import('typescript')).transpileModule, common.transpileModule)
      const options = {
        fileName: resolve('trial.tsx'),
        compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX }
      }
      const text = 'export const value: string = process.argv[2]'
      const first = ts.transpileModule(text, options)
      const observed = await import('data:text/javascript,' + encodeURIComponent(first.outputText))
      assert.equal(observed.value, process.argv[2])
      assert.deepEqual(first, ts.transpileModule(text, options))
      const changed = ts.transpileModule(text + ' + "!"', options)
      assert.notEqual(changed.outputText, first.outputText)
      const renamed = ts.transpileModule(text, { ...options, fileName: resolve('other.tsx') })
      const modified = ts.transpileModule(text, {
        ...options, compilerOptions: { ...options.compilerOptions, target: ts.ScriptTarget.ES5 }
      })
      assert.notEqual(modified.outputText, first.outputText)
      const diagnostic = ts.transpileModule('export const bad = ;', { ...options, reportDiagnostics: true })
      assert.ok(diagnostic.diagnostics.length)
      let called = false
      ts.transpileModule(text, { ...options, transformers: { before: [() => source => { called = true; return source }] } })
      assert.ok(called)
      console.log(JSON.stringify([first, changed, renamed, modified, diagnostic.diagnostics.map(d => d.code)]))
    `
    writeFileSync(entry, program)
    writeFileSync(other, program)
    const run = (file: string, label: string, bridge = true) => {
      const child = spawnSync(process.execPath, [...(bridge ? ['--import', loader] : []), file, label], {
        cwd: root, encoding: 'utf8', timeout: 15_000, env: { ...process.env, BACKLOG_TRANSFORM_DIR: dir },
      })
      expect(child.error).toBeUndefined()
      expect(child.signal).toBeNull()
      expect(child.status, child.stderr).toBe(0)
      return child.stdout
    }
    const native = run(entry, 'native', false)
    expect(run(other, 'outside')).toBe(native)
    expect(readdirSync(dir, { withFileTypes: true })).toHaveLength(0)
    expect(run(entry, 'cold')).toBe(native)
    const files = readdirSync(dir, { withFileTypes: true }).map(entry => {
      expect(entry.isFile()).toBe(true)
      return join(dir, entry.name)
    }).sort()
    expect(files).toHaveLength(supported ? 3 : 0)
    const identities = files.map(file => statSync(file).ino)
    expect(run(entry, 'warm')).toBe(native)
    expect(files.map(file => statSync(file).ino)).toEqual(identities)
    if (supported) {
      for (const file of files) writeFileSync(file, '{"truncated"')
      expect(run(entry, 'recovered')).toBe(native)
      for (const file of files) expect(statSync(file).size).toBeGreaterThan(20)
    }
  } finally { rmSync(root, { force: true, recursive: true }) }
}, 60_000)

it('preserves the real CommonJS compiler and invalidates unnamed transforms on input changes', () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'transform-require-')))
  const script = 'scripts/probes/builder/sample.mjs'
  const content = `
    import {createRequire} from 'node:module'
    const require = createRequire(import.meta.url)
    const ts = require('typescript')
    const options = { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }
    const result = ts.transpileModule('export const n: number = ' + process.argv[2], options)
    console.log(JSON.stringify(result))
  `
  const args = compilerArgs([script], content)
  const supported = ['22.23.4', '22.24.0'].includes(process.versions.node) &&
    !/--(?:import|(?:experimental-)?loader|preserve-symlinks)\b/.test(process.env.NODE_OPTIONS ?? '')
  expect(args).toEqual(supported ? ['--import', './scripts/lib/compiler-startup.mjs', script] : [script])
  for (const suffix of ['; process.execArgv', '; require.cache', '; import "node:child_process"']) {
    expect(compilerArgs([script], content + suffix)).toEqual([script])
  }
  try {
    const dir = join(root, 'artifacts')
    mkdirSync(dir, { mode: 0o700 })
    mkdirSync(join(root, 'scripts/probes/builder'), { recursive: true })
    symlinkSync(resolve('node_modules'), join(root, 'node_modules'), 'junction')
    writeFileSync(join(root, script), content)
    function run(value: string, fast = true) {
      const argv = fast ? args.map((arg: string) => arg.startsWith('./') ? resolve(arg) : arg) : [script]
      const result = spawnSync(process.execPath, [...argv, value], {
        cwd: root, env: { ...process.env, BACKLOG_TRANSFORM_DIR: dir }, encoding: 'utf8', timeout: 15_000,
      })
      expect(result.status, result.stderr).toBe(0)
      return result.stdout
    }
    const native = run('5', false)
    expect(run('5')).toBe(native)
    const ids = () => readdirSync(dir, { withFileTypes: true }).map(entry => {
      expect(entry.isFile()).toBe(true)
      return statSync(join(dir, entry.name)).ino
    })
    const first = ids()
    const enabled = supported && !!process.getuid
    expect(first.length).toBe(enabled ? 1 : 0)
    expect(run('5')).toBe(native)
    expect(ids()).toEqual(first)
    expect(run('42')).toBe(run('42', false))
    expect(ids().length).toBe(enabled ? 2 : 0)
  } finally { rmSync(root, { recursive: true, force: true }) }
}, 65_000)
