'use strict'

// Called only by the verified TypeScript import bridge. Share clean compiler
// output inside a single trusted sweep. Each probe still reads its own inputs
// and evaluates every module in its own process.
module.exports = function bind(ts, compiler, bundleHash) {
  const folder = process.env.BACKLOG_TRANSFORM_DIR
  if (!folder || !process.argv[1] || !process.getuid || !process.getBuiltinModule ||
      !/^[a-f0-9]{64}$/.test(bundleHash) || ts.version !== '6.0.3' ||
      require.cache[compiler]?.exports !== ts) return ts
  const path = process.getBuiltinModule('node:path')
  const cwd = process.cwd()
  if (!path.isAbsolute(folder) ||
      !/^scripts\/probes\/builder\/[\w-]+\.mjs$/.test(path.relative(cwd, process.argv[1]))) return ts
  const fs = process.getBuiltinModule('node:fs')
  const dir = fs.lstatSync(folder)
  if (!dir.isDirectory() || dir.uid !== process.getuid() || (dir.mode & 0o077)) {
    throw Error('Expected an owned, private transform directory')
  }
  const { createHash, randomUUID } = process.getBuiltinModule('node:crypto')
  const { isProxy } = process.getBuiltinModule('node:util').types
  const scope = [cwd, process.version, process.platform, compiler, ts.version, bundleHash]
  const hash = (prefix, text) => createHash('sha256').update(prefix, 'utf16le').update(text, 'utf16le').digest('hex')

  function ordinary(obj, keys) {
    return obj != null && typeof obj === 'object' && !isProxy(obj) &&
      Object.getPrototypeOf(obj) === Object.prototype && Reflect.ownKeys(obj).length === keys.length &&
      keys.every(key => {
        const d = Object.getOwnPropertyDescriptor(obj, key)
        return d?.enumerable && Object.hasOwn(d, 'value')
      })
  }
  function eligible(args) {
    if (args.length !== 2 || typeof args[0] !== 'string' || process.cwd() !== cwd) return false
    const named = ordinary(args[1], ['fileName', 'compilerOptions'])
    if (!named && !ordinary(args[1], ['compilerOptions'])) return false
    const { fileName, compilerOptions: o } = args[1]
    if (!ordinary(o, ['module', 'target', 'jsx']) ||
        o.target !== ts.ScriptTarget.ES2022 || o.jsx !== ts.JsxEmit.ReactJSX) return false
    return named ? typeof fileName === 'string' && path.isAbsolute(fileName) &&
      /\.tsx?$/.test(fileName) && o.module === ts.ModuleKind.ESNext :
      fileName === undefined && o.module === ts.ModuleKind.CommonJS
  }
  const original = ts.transpileModule
  function transpileModule(input, options) {
    if (!eligible(arguments)) return Reflect.apply(original, this, arguments)
    // Use UTF-16 so distinct JS strings remain distinct even with lone surrogates.
    const key = hash(JSON.stringify([scope, options.fileName, options.compilerOptions]), input)
    const file = path.join(folder, key + '.artifact')
    try {
      const item = JSON.parse(fs.readFileSync(file, 'utf8'))
      if (item?.key === key && typeof item.text === 'string' && item.checksum === hash(key, item.text)) {
        return { outputText: item.text, diagnostics: [], sourceMapText: undefined }
      }
    } catch { /* A missing or incomplete entry always runs the real compiler. */ }
    const result = Reflect.apply(original, this, arguments)
    if (!ordinary(result, ['outputText', 'diagnostics', 'sourceMapText']) ||
        typeof result.outputText !== 'string' || !Array.isArray(result.diagnostics) ||
        result.diagnostics.length !== 0 || result.sourceMapText !== undefined) return result

    // Concurrent producers publish only complete artifacts.
    const tmp = file + '.' + randomUUID()
    try {
      const text = result.outputText
      fs.writeFileSync(tmp, JSON.stringify({ key, text, checksum: hash(key, text) }), { flag: 'wx', mode: 0o600 })
      fs.renameSync(tmp, file)
    } catch {
      try { fs.unlinkSync(tmp) } catch { /* Removed with the private sweep directory. */ }
    }
    return result
  }
  // The compiler exposes getters. Keep default, named and CJS consumers on
  // the same object while leaving all other compiler methods intact.
  const wrapped = new Proxy(ts, {
    get(target, prop, receiver) {
      return prop === 'transpileModule' ? transpileModule : Reflect.get(target, prop, receiver)
    },
  })
  require.cache[compiler].exports = wrapped
  return wrapped
}
