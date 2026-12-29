// Only for short-lived jsdom jobs on the pinned Intel Mac runtime. Loading
// the DOM does not itself use fonts. Run the original discovery code on the
// first canvas API access, before the caller can observe any export.
// No substitutions for canvas, glyphs, system fonts or the drawing backend.
import { supportsCompilerStartup } from './compiler-startup-node.mjs'
import { registerHooks } from 'node:module'
import { createHash } from 'node:crypto'

const digest = 'b112d02d0475f17959b4746512872dcd883b75f75ea1defbb4d8c677eef52693'

function deferDiscovery(bytes) {
  if (!bytes || createHash('sha256').update(bytes).digest('hex') !== digest) return
  const source = bytes.toString()
  const start = source.indexOf('if (!process.env.DISABLE_SYSTEM_FONTS_LOAD)')
  const end = source.indexOf('module.exports = {', start)
  if (start < 0 || end <= start) return
  const block = source.slice(start, end)
  const discover = block.slice(block.indexOf('{') + 1, block.lastIndexOf('}'))
  return source.slice(0, start) + '\nfunction __discoverFonts() {\n' + discover +
    '\n}\n' + source.slice(end) + String.raw`
let __needsFonts = true
const __traps = Object.fromEntries(Object.getOwnPropertyNames(Reflect).map(key =>
  [key, (...args) => {
    if (__needsFonts) {
      __discoverFonts()
      __needsFonts = false
    }
    return Reflect[key](...args)
  }]))
module.exports = new Proxy(module.exports, __traps)
`
}

if (process.platform === 'darwin' && process.arch === 'x64' &&
    supportsCompilerStartup() && !process.env.DISABLE_SYSTEM_FONTS_LOAD) {
  let target
  const hook = registerHooks({
    resolve(specifier, context, next) {
      const result = next(specifier, context)
      if (specifier === '@napi-rs/canvas' && context.parentURL?.endsWith('/jsdom/lib/jsdom/utils.js') &&
          result.url.endsWith('/@napi-rs/canvas/index.js')) target = result.url
      return result
    },
    load(url, context, next) {
      const result = next(url, context)
      if (url !== target) return result
      hook.deregister()
      if (result.format && result.format !== 'commonjs') return result
      const source = deferDiscovery(result.source)
      return source ? { ...result, source } : result
    },
  })
}
