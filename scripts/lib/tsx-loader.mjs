// LOAD THE .tsx BLOCK REGISTRY IN PLAIN NODE (LIVE-4632).
//
// scripts/probe-ts.mjs resolves this repo's `@/` alias and extensionless imports, but it is a resolver only, and type
// stripping cannot read JSX, so lib/page-editor/config.tsx (the Puck block registry) and every module that imports it
// (templates/space-blocks.ts) stay out of reach. This hook adds the transform, the way scripts/check-element-names.mjs
// does: Next's own SWC binding when it loads (a tenth of the CPU of the TypeScript compiler), else the TypeScript
// compiler. Block files under components/page-editor/blocks/ and every lib/ module load for real; any other component
// (a client island a block embeds, a form) loads as a stand-in with the same export names, so importing the registry
// does not pull the whole app.
import fs from 'node:fs'
import path from 'node:path'
import { createRequire, registerHooks } from 'node:module'
import { pathToFileURL, fileURLToPath } from 'node:url'

const exists = (file) => fs.existsSync(file) && fs.statSync(file).isFile()
const sourceFile = (base) => [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts'), path.join(base, 'index.tsx')].find(exists)
const KEEP = (rel) => rel.startsWith(`components${path.sep}page-editor${path.sep}blocks${path.sep}`)

function standIn(source) {
  const names = new Set()
  const lists = new Set()
  for (const m of source.matchAll(/^export\s+(?:async\s+)?(?:function|const|let|class)\s+([A-Za-z_$][\w$]*)/gm)) names.add(m[1])
  for (const m of source.matchAll(/^export\s+const\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*(?:\[|Object\.keys\()/gm)) lists.add(m[1])
  for (const m of source.matchAll(/^export\s*\{([^}]*)\}/gm)) for (const part of m[1].split(',')) { const name = part.trim().split(/\s+as\s+/).pop()?.trim(); if (name && !name.startsWith('type ')) names.add(name) }
  return [...names].map((name) => `export const ${name} = ${lists.has(name) || /^[A-Z][A-Z0-9_]+$/.test(name) ? '[]' : /Provider$/.test(name) ? '({ children }) => children ?? null' : '() => null'}`).join('\n') + (/^export\s+default\b/m.test(source) ? '\nexport default () => null' : '')
}

async function transpiler() {
  try {
    const binding = createRequire(import.meta.url)('next/dist/build/swc')
    await binding.loadBindings?.()
    const options = { jsc: { parser: { syntax: 'typescript', tsx: true }, transform: { react: { runtime: 'automatic' } }, target: 'es2022' }, module: { type: 'es6' } }
    binding.transformSync('const a: number = 1', options)
    return (source, file) => binding.transformSync(source, { ...options, filename: file }).code
  } catch {
    const ts = (await import('typescript')).default
    return (source, file) => ts.transpileModule(source, { fileName: file, compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText
  }
}

let registered = false

/** Register the resolver and transform once. After it, `await import('../lib/page-editor/config.tsx')` works. */
export async function registerTsxLoader(root = process.cwd()) {
  if (registered) return
  registered = true
  const transpile = await transpiler()
  registerHooks({
    resolve(spec, context, next) {
      if (spec === 'server-only' || spec === 'client-only') return { url: 'data:text/javascript,', shortCircuit: true }
      const from = context.parentURL?.startsWith('file:') ? path.dirname(fileURLToPath(context.parentURL)) : root
      const base = spec.startsWith('@/') ? path.join(root, spec.slice(2)) : spec.startsWith('.') ? path.resolve(from, spec) : null
      const file = base && !base.includes(`${path.sep}node_modules${path.sep}`) ? sourceFile(base) : null
      if (file) return { url: pathToFileURL(file).href, shortCircuit: true }
      if (/^next\/[a-z-]+$/.test(spec)) return next(`${spec}.js`, context)
      return next(spec, context)
    },
    load(url, context, next) {
      if (url.startsWith('file:') && url.endsWith('.json') && !url.includes('/node_modules/')) return { format: 'json', source: fs.readFileSync(fileURLToPath(url), 'utf8'), shortCircuit: true }
      if (url.startsWith('file:') && url.endsWith('.css')) return { format: 'module', source: 'export default {}', shortCircuit: true }
      if (!url.startsWith('file:') || !/\.tsx?$/.test(url) || url.includes('/node_modules/')) return next(url, context)
      const file = fileURLToPath(url)
      const rel = path.relative(root, file)
      const source = fs.readFileSync(file, 'utf8')
      if ((rel.startsWith(`components${path.sep}`) || rel.startsWith(`app${path.sep}`)) && !KEEP(rel)) return { format: 'module', source: standIn(source), shortCircuit: true }
      return { format: 'module', source: transpile(source, file), shortCircuit: true }
    },
  })
}
