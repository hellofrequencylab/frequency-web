// An isolated child for strictly synchronous, text-only predicates. Each program
// runs unmodified in a new JS realm. No module or file contents are cached.
// Nonzero exits are real Node exits and retire this entire child.
import strict from 'node:assert/strict'
import { Console } from 'node:console'
import { accessSync, existsSync, readdirSync, realpathSync, writeSync } from 'node:fs'
import { basename, dirname, extname, isAbsolute, join, normalize, relative, resolve, sep, delimiter } from 'node:path'
import { Writable } from 'node:stream'
import { pathToFileURL, URL } from 'node:url'
import { readRepoText } from './repo-file.mjs'
import { createContext, Script, SourceTextModule, SyntheticModule } from 'node:vm'

const pathInput = file => typeof file === 'string' || file instanceof URL
const copyNames = new Script('Array.from.bind(Array)')
const textReads = Object.freeze({
  accessSync(file) {
    if (!pathInput(file)) throw TypeError('Expected a path')
    accessSync(file)
  },
  existsSync(file) {
    if (!pathInput(file)) throw TypeError('Expected a path')
    return existsSync(file)
  },
  readFileSync(file, encoding) {
    if (!pathInput(file) || !/^utf-?8$/i.test(encoding)) throw TypeError('Expected a text file')
    return readRepoText(file, encoding)
  },
})
const paths = Object.freeze({ basename, dirname, extname, isAbsolute, join, normalize, relative, resolve, sep, delimiter })
function builtin(name, reads) {
  if (name === 'node:assert/strict' || name === 'assert/strict') return strict
  if (name === 'node:path' || name === 'path') return paths
  if (name !== 'fs' && name !== 'node:fs') throw TypeError('Unexpected import')
  return reads
}

let busy = false
let diagnostics
const stderr = new Writable({
  write(chunk, _, done) {
    if (diagnostics.length < 8192) diagnostics = Buffer.concat([diagnostics, chunk.subarray(0, 8192 - diagnostics.length)])
    done()
  },
})
process.on('message', async ({ seq, args, source }) => {
  if (busy) throw Error('Overlapping context jobs')
  busy = true
  diagnostics = Buffer.alloc(0)
  const inline = args[0] === '-e'
  // Capture this job's pristine Array constructor before evaluating any
  // source. Only strings cross into this realm, never the host array.
  let copy
  const reads = Object.freeze({
    ...textReads,
    readdirSync(file, ...options) {
      if (!pathInput(file) || options.length) throw TypeError('Expected a single directory path')
      return copy(readdirSync(file))
    },
  })
  const context = createContext({
    console: new Console({ stdout: process.stdout, stderr }),
    process: Object.freeze({
      cwd: process.cwd.bind(process),
      // The eligibility check only admits a direct argv[2] read.
      argv: Object.freeze([process.execPath, args[0], args[1]]),
      exit(code) {
        // Success is admitted only as the final top-level statement.
        // It cannot return into a function, loop, conditional or finally.
        if (code === 0) return
        if (![1, 2, 79, 127].includes(code)) throw Error('Unexpected context exit code')
        // An uncaught exception can also terminate Node with status 1. Only
        // deliberate exits carry this marker, tied to the specific job.
        const marker = Buffer.from(JSON.stringify({ seq, code, stderr: diagnostics.toString('utf8') }))
        if (writeSync(5, marker) !== marker.length) throw Error('Incomplete exit marker')
        process.exit(code)
      },
    }),
    ...(inline ? { require: name => builtin(name, reads) } : { URL }),
  }, { codeGeneration: { strings: false, wasm: false } })
  copy = copyNames.runInContext(context)
  if (inline) {
    new Script(source, { filename: '[eval]' }).runInContext(context)
  } else {
    const mod = new SourceTextModule(source, {
      context, identifier: pathToFileURL(args[0]).href,
      // Node resolves the entry's real path, including symlinks, before
      // constructing its file URL. Resolve only if the module uses import.meta.
      initializeImportMeta(meta) { meta.url = pathToFileURL(realpathSync(args[0])).href },
    })
    await mod.link(name => {
      const exports = builtin(name, reads)
      return new SyntheticModule(['default', ...Object.keys(exports)], function () {
        this.setExport('default', exports)
        for (const [key, fn] of Object.entries(exports)) this.setExport(key, fn)
      }, { context, identifier: name })
    })
    await mod.evaluate()
  }
  // Direct nonzero exits above use the inherited native exit report instead.
  // A natural return reports the same process clock to fd 3. The original
  // preload independently reconciles the entire host at its actual exit.
  const { user, system } = process.cpuUsage()
  writeSync(3, 'context-cpu ' + ((user + system) / 1000).toFixed(3) + '\n')
  const end = process.cpuUsage()
  busy = false
  process.send({ seq, cpu: (end.user + end.system) / 1000, status: 0, stderr: diagnostics.toString('utf8') })
})
