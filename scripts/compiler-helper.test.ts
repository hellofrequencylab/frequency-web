import { spawnSync } from 'node:child_process'
import { appendFileSync, copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { expect, it } from 'vitest'
import { compilerArgs } from './lib/compiler-startup-args.mjs'
import { supportsCompilerStartup } from './lib/compiler-startup-node.mjs'

const args = ['scripts/probes/example.mjs']
const source = "import { loadProbeModule as load } from '../lib/probe-module.mjs'"
const flags = ['--import', './scripts/lib/compiler-startup.mjs']

it('selects only a direct static helper import on a supported runtime', () => {
  const supported = supportsCompilerStartup() &&
    !/--(?:import|(?:experimental-)?loader|preserve-symlinks)\b/.test(process.env.NODE_OPTIONS ?? '')
  expect(compilerArgs(args, source)).toEqual(supported ? [...flags, ...args] : args)
  const nested = ['scripts/probes/nested/example.mjs']
  expect(compilerArgs(nested, source)).toBe(nested)
  for (const other of [
    source.replace('loadProbeModule', 'anotherExport'), source.replace('probe-module', 'another'),
    source + '; process.execArgv', source + '; import "node:child_process"', source + '; import "other"',
    source + '; import("typescript")', source + '; import/* plugin */("typescript")', source + '; require("typescript")', source + '; registerHooks({})',
    "import * as tools from '../lib/probe-module.mjs'", "export * from '../lib/probe-module.mjs'",
  ]) expect(compilerArgs(args, other)).toBe(args)
})

it('runs the native helper and restores the native loader when helper bytes change', { timeout: 45_000 }, () => {
  const root = mkdtempSync(join(tmpdir(), 'compiler-helper-'))
  try {
    symlinkSync(resolve('node_modules'), join(root, 'node_modules'), 'junction')
    mkdirSync(join(root, 'scripts/lib'), { recursive: true })
    mkdirSync(join(root, 'scripts/probes'))
    for (const file of ['compiler-startup.mjs', 'compiler-startup-node.mjs', 'probe-module.mjs', 'transform-cache.cjs']) {
      copyFileSync(join('scripts/lib', file), join(root, 'scripts/lib', file))
    }
    writeFileSync(join(root, 'sample.ts'), 'export const value: number = 37')
    const script = source + '; console.log(load("sample.ts").value)'
    writeFileSync(join(root, args[0]), script)
    writeFileSync(join(root, 'observe.mjs'), `
      import { registerHooks } from 'node:module'
      const compiler = import.meta.resolve('typescript')
      registerHooks({load(url, context, next) {
        const result = next(url, context)
        if (url === compiler && result.format === 'module') process.stderr.write('verified-bridge')
        return result
      }})
    `)
    const run = (preload: string[]) => {
      const child = spawnSync(process.execPath, [...preload, '--import', './observe.mjs', ...args], {
        cwd: root, encoding: 'utf8', timeout: 15_000,
      })
      expect(child.error).toBeUndefined()
      expect(child.status, child.stderr).toBe(0)
      expect(child.stdout.trim()).toBe('37')
      return child.stderr.includes('verified-bridge')
    }
    expect(run([])).toBe(false)
    expect(run(flags)).toBe(supportsCompilerStartup())
    writeFileSync(join(root, 'scripts/probes/indirect.mjs'), script)
    writeFileSync(join(root, args[0]), 'import "./indirect.mjs"')
    expect(run(flags)).toBe(false)
    writeFileSync(join(root, args[0]), script)
    appendFileSync(join(root, 'scripts/lib/probe-module.mjs'), '\n// changed fixture\n')
    expect(run(flags)).toBe(false)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
