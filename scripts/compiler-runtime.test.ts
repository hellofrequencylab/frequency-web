import { expect, it } from 'vitest'
import { compilerArgs, compilerQueues, planCommand } from './lib/compiler-startup-args.mjs'

const source = "import ts from 'typescript'"
const prefix = ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', '--experimental-strip-types']
const script = ['scripts/graph.mjs', '--complete']
it('keeps strip-types and the warning filter intact before the real compiler preload', () => {
  const args = [...prefix, ...script]
  const supported = process.versions.node === '22.23.4' &&
    !/--(?:import|(?:experimental-)?loader|preserve-symlinks)\b/.test(process.env.NODE_OPTIONS ?? '')
  if (supported) expect(compilerArgs(args, source)).toEqual([...prefix, '--import', './scripts/lib/compiler-startup.mjs', ...script])
  else expect(compilerArgs(args, source)).toBe(args)
  expect(args).toEqual([...prefix, ...script])
})

it('leaves other runtime flags, loaders, indirect scripts and child processes on the original path', () => {
  for (const args of [
    prefix, [...prefix].reverse().concat(script), [prefix[1], ...script],
    [...prefix, '--import', './scripts/probe-ts.mjs', ...script],
    [...prefix, ...prefix, ...script], [...prefix, '-e', source],
    [...prefix, 'scripts/../graph.mjs'], [...prefix, ...script, '$arg'],
  ]) expect(compilerArgs(args, source)).toBe(args)
  const args = [...prefix, ...script]
  for (const other of ['import("typescript")', source + '; import "node:child_process"', source + '; process.execArgv']) {
    expect(compilerArgs(args, other)).toBe(args)
  }
})

it('runs each row once, with smaller renders first and original indices intact', () => {
  const rows = ['large', 'other', 'small', 'medium', 'small'].map(cmd => ({ verify: { kind: 'cmd', cmd } }))
  const sizes = new Map([['small', 5], ['medium', 10], ['large', 31]])
  const { render, ordinary } = compilerQueues(rows, (cmd: string) => ({ args: [cmd], renderBytes: sizes.get(cmd) ?? 0 }))
  expect(render).toEqual([2, 4, 3, 0])
  expect(ordinary).toEqual([1])
  expect([...render, ...ordinary].sort()).toEqual([0, 1, 2, 3, 4])
})

it('leaves pipelines and nonexistent scripts to normal shell or child diagnostics', () => {
  expect(planCommand('node scripts/example.mjs || exit 0')).toEqual({ args: null, renderBytes: 0 })
  expect(planCommand('node scripts/nonexistent-render.mjs')).toEqual({
    args: process.platform === 'win32' ? null : ['scripts/nonexistent-render.mjs'], renderBytes: 0,
  })
})
