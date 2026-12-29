// Execution hint only. Unrecognized code always uses the original process.
// Analyze literal programs, never evaluate them or rewrite their exit behavior.
import { createRequire } from 'node:module'
import { dispatchReads } from './probe-dispatch.mjs'

const require = createRequire(import.meta.url)
const allowed = {
  fs: new Set('readFileSync existsSync accessSync readdirSync statSync lstatSync readlinkSync realpathSync'.split(' ')),
  path: new Set('join dirname basename extname relative normalize resolve parse isAbsolute sep delimiter'.split(' ')),
  url: new Set(['fileURLToPath', 'pathToFileURL']),
  'assert/strict': new Set('ok equal notEqual strictEqual notStrictEqual deepEqual notDeepEqual deepStrictEqual notDeepStrictEqual match doesNotMatch throws doesNotThrow fail'.split(' ')),
}
// Only direct consumers of plain directory names qualify. Dirents, Buffer
// encodings, recursive options and escaped directory arrays use a separate process.
const directoryMethods = new Set('every filter find forEach includes join map some sort'.split(' '))
// Unlike +, these operators can only produce a numeric property key or
// throw. The operands still undergo the full inspection recursively.
const numericOps = new Set('- * / % & | ^ << >> >>>'.split(' '))
// Keep deep comparisons and callbacks in a separate process. These methods
// call Node's own strict assertions with primitives or locally created regexes.
const directAssertions = new Set('ok equal notEqual strictEqual notStrictEqual match doesNotMatch'.split(' '))
const forbidden = new Set(('global globalThis this eval Function AsyncFunction constructor prototype __proto__ Reflect ' +
  'getPrototypeOf setPrototypeOf getOwnPropertyDescriptor getOwnPropertyDescriptors defineProperty defineProperties ' +
  'module exports __dirname __filename arguments caller callee requireMain requireResolve ' +
  'Date performance crypto random ErrorCaptureStackTrace stack captureStackTrace prepareStackTrace ' +
  'Promise Atomics SharedArrayBuffer WebAssembly WeakRef FinalizationRegistry fetch navigator MessageChannel ' +
  'MessagePort BroadcastChannel Worker WebSocket EventSource AbortSignal AbortController File Blob Response Headers Request setTimeout setImmediate setInterval queueMicrotask clearTimeout clearImmediate ' +
  'clearInterval Buffer localStorage sessionStorage').split(' '))
// Node injects additional globals into scripts and into its -e environment.
// Even implicit references may affect a branch without throwing.
const nodeGlobals = new Set(('URL URLSearchParams URLPattern atob btoa DOMException TextEncoder TextDecoder ' +
  'structuredClone CustomEvent Event EventTarget MessageEvent CloseEvent FormData FileReader ' +
  'CompressionStream DecompressionStream ReadableStream WritableStream TransformStream ' +
  'ByteLengthQueuingStrategy CountQueuingStrategy setImmediate processBinding gc ' +
  'fromAsync then catch finally').split(' '))
const unsupported = new Set(('ImportExpression ThisExpression WithStatement AwaitExpression YieldExpression ' +
  'ExportNamedDeclaration ExportDefaultDeclaration ExportAllDeclaration ClassExpression ClassDeclaration ' +
  'TaggedTemplateExpression DebuggerStatement').split(' '))
let parse
const reject = () => { throw new Error('use a separate process') }

function builtin(name) {
  const key = name?.replace(/^node:/, '')
  if (!Object.hasOwn(allowed, key)) reject()
  return key
}

function inspect(tree, inline, args) {
  // A fresh context can share an interpreter only for primitive, synchronous
  // text reads. Other reads, API identity or realm-sensitive code use a separate process.
  const dispatch = dispatchReads(tree, args)
  let simple = true
  const last = tree.body.at(-1)?.expression
  const terminalCode = node => node?.type === 'Literal' && [0, 1, 2, 79, 127].includes(node.value)
  function terminalExit(call) {
    if (call !== last) return false
    const value = call.arguments[0]
    return terminalCode(value) || (value?.type === 'ConditionalExpression' &&
      terminalCode(value.consequent) && terminalCode(value.alternate))
  }
  let readsFile = false
  const modules = new Map()
  const functions = new Map()
  const bindings = new Set()
  const calls = new Set()
  const urlRoots = new Set()
  const urlBindings = new Set()
  const fileInputs = new Set()
  const directoryReads = new Set()
  const isURL = node => node?.type === 'NewExpression' && node.callee.name === 'URL'
  const isBase = node => node?.type === 'MemberExpression' && node.object.type === 'MetaProperty' &&
    node.object.meta.name === 'import' && !node.computed && node.property.name === 'url'
  function bind(id, mod, key) {
    if (!id || id.type !== 'Identifier' || ['console', 'process', 'require'].includes(id.name)) reject()
    if (mod === 'fs') readsFile = true
    else if (mod !== 'path' && mod !== 'assert/strict') simple = false
    bindings.add(id)
    if (key == null || key === 'default') modules.set(id.name, mod)
    else {
      if (!allowed[mod].has(key)) reject()
      functions.set(id.name, [mod, key])
    }
  }
  // Only direct, top-level builtin bindings. No computed imports or aliases
  // of module objects passed to other code.
  for (const stmt of tree.body) {
    if (stmt.type === 'ImportDeclaration') {
      if (inline || stmt.attributes?.length) reject()
      const mod = builtin(stmt.source.value)
      for (const spec of stmt.specifiers) bind(spec.local, mod, spec.imported?.name ?? spec.imported?.value)
    }
    if (stmt.type !== 'VariableDeclaration' || stmt.kind !== 'const') continue
    for (const { id, init } of stmt.declarations) {
      if (!inline && id.type === 'Identifier' && isURL(init) && isBase(init.arguments[1])) {
        urlRoots.add(id.name)
        urlBindings.add(id)
        urlBindings.add(init)
      }
      if (!inline || init?.type !== 'CallExpression' || init.callee.name !== 'require') continue
      if (init.arguments.length !== 1 || init.arguments[0].type !== 'Literal') reject()
      const mod = builtin(init.arguments[0].value)
      calls.add(init.callee)
      if (id.type === 'Identifier') bind(id, mod)
      else for (const prop of id.properties) {
        if (prop.computed || !prop.key?.name) reject()
        bind(prop.value, mod, prop.key.name)
        bindings.add(prop.key)
      }
    }
  }
  function checkCall(node, parent, mod, method) {
    if (!allowed[mod].has(method)) reject()
    if (mod === 'fs') {
      if (method === 'readdirSync') {
        if (!directoryReads.has(parent) || parent.arguments.length !== 1) simple = false
      } else if (method === 'accessSync') {
        if (parent?.type !== 'CallExpression' || parent.arguments.length !== 1) simple = false
      } else if (!['readFileSync', 'existsSync'].includes(method)) simple = false
      if (parent?.type === 'CallExpression') fileInputs.add(parent.arguments[0])
    } else if (mod === 'path') {
      if (method === 'parse') simple = false
    } else if (mod !== 'assert/strict' || !directAssertions.has(method)) simple = false
    if (mod === 'path' && (method === 'sep' || method === 'delimiter')) return
    if (parent?.type !== 'CallExpression' || parent.callee !== node) reject()
    if (mod === 'fs') {
      const args = parent.arguments
      if (!args.length || args.some(arg => arg.type === 'SpreadElement')) reject()
      if (method === 'readFileSync') {
        if (args.length !== 2 || !/^utf-?8$/i.test(args[1].value)) simple = false
        // A numeric descriptor can be a runner pipe. A flag option can open
        // a file for writing even when the method name says read.
        if (args[0].type === 'Literal' && typeof args[0].value !== 'string') reject()
        if (args[0].type === 'Literal' && /^\/(?:dev|proc)\//.test(args[0].value)) reject()
        if (['UnaryExpression', 'UpdateExpression', 'ObjectExpression', 'ArrayExpression'].includes(args[0].type)) reject()
        if (args.length > 2 || (args.length === 2 && typeof args[1].value !== 'string')) reject()
      }
    }
  }
  function walk(node, parent, outer) {
    if (node.type === 'CallExpression' && parent?.type === 'MemberExpression' &&
        parent.object === node && !parent.computed && !parent.optional &&
        (parent.property.name === 'length' || (directoryMethods.has(parent.property.name) &&
          outer?.type === 'CallExpression' && outer.callee === parent))) directoryReads.add(node)
    // An actual native URL may flow only into a filesystem read, either
    // directly from import.meta.url or via one immutable module-root binding.
    // Never allow a host URL object or constructor to act as general state.
    if (isURL(node)) {
      const base = node.arguments[1]
      if (inline || node.arguments.length !== 2 || node.arguments.some(arg => arg.type === 'SpreadElement') ||
          !(isBase(base) || (base.type === 'Identifier' && urlRoots.has(base.name))) ||
          !(fileInputs.has(node) || urlBindings.has(node))) simple = false
    }
    if (node.type === 'Identifier' && urlRoots.has(node.name) && !urlBindings.has(node) &&
        !(isURL(parent) && parent.arguments[1] === node)) simple = false
    if (node.type === 'MetaProperty' && (!(isURL(outer) && outer.arguments[1] === parent) ||
        process.env.NODE_OPTIONS?.includes('preserve-symlinks'))) simple = false
    if (node.type === 'TryStatement' ||
        node.type === 'VariableDeclaration' && node.kind === 'var' ||
        node.type === 'Identifier' && nodeGlobals.has(node.name) && !(isURL(parent) && parent.callee === node) ||
        node.type === 'UnaryExpression' && node.operator === 'typeof') simple = false
    if (unsupported.has(node.type) || node.async || node.generator) reject()
    if (node.optional) {
      // Optional reads of ordinary data still undergo the full walk below.
      // Keep optional calls and access to special bindings on the native path.
      if (node.type !== 'MemberExpression' || node.object.type === 'CallExpression' &&
          node.object.callee.name === 'require') reject()
      if (node.object.type === 'Identifier' && (modules.has(node.object.name) ||
          functions.has(node.object.name) || ['process', 'console', 'require'].includes(node.object.name))) reject()
    }
    if (node.computed && !dispatch.has(node)) {
      if (node.type !== 'MemberExpression') reject()
      const index = node.property
      if (!Number.isInteger(index.value) &&
          !(index.type === 'BinaryExpression' && numericOps.has(index.operator))) reject()
    }
    if (node.type === 'AssignmentExpression' && node.left.type !== 'Identifier') reject()
    if (node.type === 'UpdateExpression' && node.argument.type !== 'Identifier') reject()
    if (node.type === 'UnaryExpression' && node.operator === 'delete') reject()
    if (node.type === 'MetaProperty' && (inline || node.meta.name !== 'import' || parent.property?.name !== 'url')) reject()
    if (node.type === 'MemberExpression' && node.object.type === 'CallExpression' &&
        node.object.callee.name === 'require') checkCall(node, parent, 'fs', node.property.name)
    if (node.type === 'Identifier') {
      const name = node.name
      if (forbidden.has(name)) reject()
      if (name === 'require' && !calls.has(node)) {
        // Also recognize require('fs').readFileSync(...), but never hand a
        // module object to a variable, callback or computed property.
        if (!inline || parent.type !== 'CallExpression' || parent.callee !== node ||
            parent.arguments.length !== 1 || parent.arguments[0].type !== 'Literal' ||
            builtin(parent.arguments[0].value) !== 'fs' || outer?.type !== 'MemberExpression' ||
            outer.object !== parent || outer.computed) reject()
        readsFile = true
      }
      if (bindings.has(node) || (parent.type === 'MemberExpression' && parent.property === node)) return
      if (functions.has(name)) checkCall(node, parent, ...functions.get(name))
      if (name === 'process' || name === 'console' || modules.has(name)) {
        const mod = modules.get(name)
        if (mod === 'assert/strict' && parent.type === 'CallExpression' && parent.callee === node) return
        if (parent.type !== 'MemberExpression' || parent.object !== node || parent.computed) reject()
        const key = parent.property.name
        if (name === 'process' && key === 'argv' && !inline && outer?.object === parent &&
            outer.computed && outer.property.type === 'Literal' && outer.property.value === 2 &&
            args.length === 2) return
        if (name === 'process' && key !== 'cwd') {
          if (key !== 'exit' || outer?.arguments?.length !== 1 ||
              (![1, 2, 79, 127].includes(outer.arguments[0].value) && !terminalExit(outer))) simple = false
        }
        if (mod) checkCall(parent, outer, mod, key)
        else if (name === 'process' && key === 'argv' && !inline) return
        else {
          if (outer?.type !== 'CallExpression' || outer.callee !== parent) reject()
          if (!(name === 'console' ? ['log', 'warn', 'error'] : ['exit', 'cwd']).includes(key)) reject()
        }
      }
      return
    }
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) {
        for (const child of value) if (child?.type) walk(child, node, parent)
      } else if (value?.type) walk(value, node, parent)
    }
  }
  walk(tree)
  return readsFile && simple
}

export function eligible(args, source) {
  if (!Array.isArray(args) || typeof source !== 'string' || !source.length || source.length > 128 * 1024) return false
  // Cheap fallback for obviously unsuitable inputs; passing this filter is
  // never enough to be eligible. Parse every candidate in its actual mode.
  if (!/['"](?:node:)?fs['"]/.test(source) || /\b(?:child_process|worker_threads|typescript|jsdom)\b/.test(source)) return false
  if (!args.every(arg => typeof arg === 'string' && !arg.includes('\0'))) return false
  const inline = args[0] === '-e'
  if (inline ? args.length !== 2 || args[1] !== source :
    !/^scripts\/(?:[\w-]+\/)*[\w.-]+\.mjs$/.test(args[0]) || !args.slice(1).every(arg => /^[\w./=-]+$/.test(arg))) return false
  try {
    parse ??= require('next/dist/compiled/acorn').parse
    return inspect(parse(source, { ecmaVersion: 2023, sourceType: inline ? 'script' : 'module' }), inline, args)
  } catch {
    return false
  }
}
