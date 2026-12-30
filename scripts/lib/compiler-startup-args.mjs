// Pure scheduling hint. Refuse unknown flags, shell syntax, scoped loaders and any
// script that can observe or propagate the added Node argument.
import { supportsCompilerStartup } from './compiler-startup-node.mjs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { repoPath } from './repo-file.mjs'
import { closeSync, constants, fstatSync, openSync, readFileSync, statSync } from 'node:fs'
import { directNodeArgs } from './direct-node.mjs'

const require = createRequire(import.meta.url)
let parse
export function compilerArgs(args, source) {
  // Only this exact warning and built-in stripping pair is transparent.
  // Keep both switches in order and reject additional loaders or DOM flags.
  if (Array.isArray(args) && args[0] === '--disable-warning=MODULE_TYPELESS_PACKAGE_JSON' &&
      args[1] === '--experimental-strip-types') {
    const tail = args.slice(2)
    const selected = selectCompiler(tail, source)
    if (selected === tail || selected[0] !== '--import' || selected.length !== tail.length + 2) return args
    return [...args.slice(0, 2), ...selected]
  }
  return selectCompiler(args, source)
}

function selectCompiler(args, source) {
  if (!supportsCompilerStartup() || !Array.isArray(args) ||
      typeof args[0] !== 'string' || !/^scripts\/(?:[\w-]+\/)*[\w.-]+\.mjs$/.test(args[0]) ||
      !args.slice(1).every(arg => typeof arg === 'string' && /^[\w./=-]+$/.test(arg)) ||
      typeof source !== 'string' || !/['"](?:typescript|jsdom|\.\.\/lib\/probe-module\.mjs)['"]/.test(source) ||
      /\b(?:child_process|worker_threads|execArgv|fork|cluster)\b/.test(source) ||
      /--(?:import|(?:experimental-)?loader|preserve-symlinks)\b/.test(process.env.NODE_OPTIONS ?? '')) return args
  try {
    parse ??= require('next/dist/compiled/acorn').parse
    const tree = parse(source, { ecmaVersion: 2023, sourceType: 'module' })
    // Standalone CSS renderers do sustained selector matching. Keep V8's
    // optimizer enabled and defer only native canvas startup. No other loaders.
    if (process.platform === 'darwin' && process.arch === 'x64' &&
        /\bnew\s+JSDOM\s*\(/.test(source) && /\.css['"]/.test(source) &&
        !/\b(?:GlobalFonts|DISABLE_SYSTEM_FONTS_LOAD|registerHooks|getContext|require|typescript)\b|\bimport\s*\(/.test(source) &&
        tree.body.some(node => node.type === 'ImportDeclaration' && node.source.value === 'jsdom') &&
        tree.body.every(node => !node.source || ['jsdom', 'node:fs', 'fs', 'node:path'].includes(node.source.value))) {
      return ['--import', './scripts/lib/dom-startup.mjs', ...args]
    }
    const imports = tree.body.filter(item => item.source?.value === 'typescript')
    // Only static named imports from the direct probe directory. Leave
    // custom loaders, dynamic imports and other helper graphs with Node.
    if (!imports.length && /^scripts\/probes\/[\w-]+\.mjs$/.test(args[0]) &&
        !/\b(?:(?:import|require)\s*(?:\(|\/)|registerHooks\b)/.test(source)) {
      const helpers = tree.body.filter(node => node.source?.value === '../lib/probe-module.mjs')
      const entry = helpers[0]
      if (helpers.length === 1 && entry.type === 'ImportDeclaration' &&
          entry.specifiers.length && entry.specifiers.every(item => item.type === 'ImportSpecifier' &&
            ['loadProbeModule', 'loadPureProbeExport'].includes(item.imported.name)) &&
          tree.body.every(node => !node.source || node === entry ||
            ['node:assert/strict', 'node:crypto', 'node:fs', 'node:path', 'node:url'].includes(node.source.value))) {
        return ['--import', './scripts/lib/compiler-startup.mjs', ...args]
      }
    }
    // Only plain, direct CommonJS builder loaders using the same isolated TS
    // transform. Never reinterpret a dynamic import or an arbitrary require.
    if (!imports.length && /^scripts\/probes\/builder\/[\w-]+\.mjs$/.test(args[0]) &&
        tree.body.some(stmt => stmt.type === 'VariableDeclaration' && stmt.kind === 'const' &&
          stmt.declarations.some(({ id, init }) => id.name === 'ts' && init?.type === 'CallExpression' &&
            init.callee.name === 'require' && init.arguments.length === 1 && init.arguments[0].value === 'typescript')) &&
        /\bts\.transpileModule\(/.test(source) && !/\b(?:registerHooks|require\.cache)\b/.test(source)) {
      return ['--import', './scripts/lib/compiler-startup.mjs', ...args]
    }
    if (imports.length === 1 && imports[0].type === 'ImportDeclaration' &&
        imports[0].specifiers.length === 1 && imports[0].specifiers[0].type === 'ImportDefaultSpecifier') {
      const startup = ['--import', './scripts/lib/compiler-startup.mjs']
      if (process.platform === 'darwin' && process.arch === 'x64' &&
          tree.body.some(item => item.type === 'ImportDeclaration' && item.source.value === 'jsdom') &&
          !tree.body.some(item => /^(?:@napi-rs\/)?canvas$/.test(item.source?.value ?? '')) &&
          !/(?:@napi-rs\/canvas|\bGlobalFonts\b|DISABLE_SYSTEM_FONTS_LOAD|\b(?:import|require)\s*\(\s*['"]canvas['"])/.test(source)) {
        // These are one-shot processes. Keep the real compiler, but limit
        // speculative compilation to small hot functions and avoid GC fan-out.
        return ['--max-optimized-bytecode-size=192', '--single-threaded-gc', ...startup, '--import', './scripts/lib/dom-startup.mjs', ...args]
      }
      return [...startup, ...args]
    }
  } catch { /* Unknown grammar stays on the ordinary path. */ }
  return args
}

// Read only regular standalone scripts. Hints never replace execution, and
// every command whose syntax we cannot prove literal still uses the shell.
export function planCommand(cmd) {
  const args = directNodeArgs(cmd)
  const file = args?.find(arg => /^scripts\/(?:[\w-]+\/)*[\w.-]+\.mjs$/.test(arg))
  if (file && !args.includes('-e') && supportsCompilerStartup()) {
    try {
      // Pin the object for both inspection and reading. A FIFO must never
      // block planning, and a symlink keeps the ordinary Node launch.
      const approved = repoPath(file)
      if (approved !== resolve(file)) return { args, renderBytes: 0 }
      const fd = openSync(approved, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW)
      try {
        const opened = fstatSync(fd)
        if (!opened.isFile() || repoPath(approved) !== approved) return { args, renderBytes: 0 }
        // The directory may have changed between resolution and open.
        const expected = statSync(approved)
        if (opened.dev !== expected.dev || opened.ino !== expected.ino) return { args, renderBytes: 0 }
        const source = readFileSync(fd, 'utf8')
        const launch = compilerArgs(args, source)
        const render = launch !== args && /^scripts\/probes\/builder\//.test(file) &&
          /['"]jsdom['"]/.test(source) && /\bts\.transpileModule\(/.test(source)
        return { args: launch, renderBytes: render ? source.length : 0 }
      } finally {
        closeSync(fd)
      }
    } catch { /* Missing or unreadable scripts must fail in their own child. */ }
  }
  return { args, renderBytes: 0 }
}

// Keep overlapping compiler + DOM jobs in one lane. Run small renders before
// larger graph walks so identical compiler output is available to reuse.
// The indices are the original ones, including for calibration and reporting.
export function compilerQueues(rows, plan = planCommand) {
  const render = [], ordinary = []
  const lengths = new Map()
  rows.forEach(({ verify }, i) => {
    const size = verify.kind === 'cmd' ? plan(verify.cmd).renderBytes : 0
    if (size) { lengths.set(i, size); render.push(i) }
    else ordinary.push(i)
  })
  render.sort((a, b) => lengths.get(a) - lengths.get(b))
  return { render, ordinary }
}
