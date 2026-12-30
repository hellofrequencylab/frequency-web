import assert from 'node:assert/strict'
import { compilerArgs } from '../lib/compiler-startup-args.mjs'
import { supportsCompilerStartup } from '../lib/compiler-startup-node.mjs'

const input = ['scripts/probes/example.mjs']
const source = "import { loadProbeModule as load } from '../lib/probe-module.mjs'"
const supported = supportsCompilerStartup() &&
  !/--(?:import|(?:experimental-)?loader|preserve-symlinks)\b/.test(process.env.NODE_OPTIONS ?? '')
const planned = compilerArgs(input, source)
assert.deepEqual(planned, supported ? ['--import', './scripts/lib/compiler-startup.mjs', ...input] : input)
assert.equal(compilerArgs(input, source.replace('probe-module', 'another-helper')), input)
assert.equal(compilerArgs(input, source + '; process.execArgv'), input)
assert.equal(compilerArgs(input, source + '; import("typescript")'), input)
assert.equal(compilerArgs(input, source + '; import "node:child_process"'), input)
assert.equal(compilerArgs(input, source + '; import "another-package"'), input)
