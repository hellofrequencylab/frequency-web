// Node 22 lexes the complete TS bundle to expose CommonJS named imports.
// Its generated export table already supplies the very same names. Read
// that table only for the byte-identical, independently verified build,
// and import the actual compiler at the usual point in evaluation order.
// The ESM URL, default export, named snapshots and CommonJS cache stay shared.
import { supportsCompilerStartup } from './compiler-startup-node.mjs'
import { createHash } from 'node:crypto'
import { registerHooks } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { readFileSync, realpathSync } from 'node:fs'

const bundleHash = '569177652966bd528c319171c7dd22860dbf72bde116cbc4f644f1d02bb12e39'
const helperUrl = new URL('./probe-module.mjs', import.meta.url).href
const helperHash = 'ebddba972f7045bd016aa56bc39e8225721d09c008c09cf45e6061535c6e1e82'
const namespaceHash = '028c453fdc5379425ba414c85137ab057b010f6617ec62c4fea94e6f781b5122'
const digest = bytes => createHash('sha256').update(bytes).digest('hex')

const binder = JSON.stringify(fileURLToPath(new URL('./transform-cache.cjs', import.meta.url)))
function bridge(source) {
  if (!Buffer.isBuffer(source) || digest(source) !== bundleHash) return
  const table = source.toString('utf8', 0, 130000).split('__export(typescript_exports, {\n')[1]?.split('\n});')[0]
  if (!table) return
  const names = [...table.matchAll(/^  ([$\w]+): \(\) => /gm)].map(match => match[1]).sort().join(',')
  if (digest(names) !== namespaceHash) return
  return `import { createRequire as __create } from 'node:module'
import { fileURLToPath as __path } from 'node:url'
const __require = __create(import.meta.url)
const __file = __path(import.meta.url)
const __native = __require(__file)
const __ts = process.env.BACKLOG_TRANSFORM_DIR
  ? __require(${binder})(__native, __file, '${bundleHash}') : __native
export default __ts
export const { ${names} } = __ts`
}

function install() {
  if (!supportsCompilerStartup() || !process.argv[1]) return
  let entry, compiler
  try {
    entry = pathToFileURL(realpathSync(process.argv[1])).href
    compiler = import.meta.resolve('typescript')
  } catch { return }
  let selected = false, helperRequested = false, verifiedHelper = false
  const hook = registerHooks({
    resolve(specifier, context, next) {
      const result = next(specifier, context)
      if (specifier === '../lib/probe-module.mjs' && context.parentURL === entry && result.url === helperUrl &&
          context.conditions?.includes('import')) helperRequested = true
      const knownParent = context.parentURL === entry || (verifiedHelper && context.parentURL === helperUrl)
      if (specifier === 'typescript' && result.url === compiler && knownParent && context.conditions?.includes('import')) {
        selected = true
        // An untyped .js package otherwise incurs a full syntax-detection
        // pass over the compiler before Node loads it again as CommonJS.
        // Pin the format only for the known bundle. Keep the real loader
        // chain, and verify the bytes it returns again before bridging.
        if (!result.format && digest(readFileSync(new URL(compiler))) === bundleHash) {
          return { ...result, format: 'commonjs' }
        }
      }
      return result
    },
    load(url, context, next) {
      const result = next(url, context)
      if (helperRequested && url === helperUrl) {
        // Keep the ordinary loader when the repository helper changes.
        verifiedHelper = result.format === 'module' && !!result.source && digest(result.source) === helperHash
        return result
      }
      if (url !== compiler) return result
      // A synchronous createRequire() can use a package.json base. Verify
      // the exact installed bundle before binding at the end of evaluation.
      if (!selected && process.env.BACKLOG_TRANSFORM_DIR && (result.format === undefined || result.format === 'commonjs') &&
          context.conditions?.includes('require') && result.source && digest(result.source) === bundleHash) {
        hook.deregister()
        return { ...result, source: result.source.toString() +
          `\n;module.exports = require(${binder})(module.exports, __filename, '${bundleHash}')\n` }
      }
      if (!selected || !context.conditions?.includes('import')) return result
      hook.deregister()
      if (result.format !== 'commonjs' || Object.keys(context.importAttributes ?? {}).length) return result
      const source = bridge(result.source)
      return source ? { format: 'module', source } : result
    },
  })
}
install()
