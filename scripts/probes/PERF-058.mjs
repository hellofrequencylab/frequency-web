import assert from 'node:assert/strict'
import { createExportIndex } from '../maintenance/dead-exports.mjs'

const declarations = new Map([
  ['perf058Alpha', 'home.ts'], ['perf058Alpha2', 'home.ts'],
  ['$perf058', 'home.ts'], ['__perf058', 'home.ts'], ['perf058Duplicate', null],
])
const scan = createExportIndex(declarations)
scan.consume('home.ts', 'perf058Alpha perf058Alpha2 $perf058 __perf058 perf058Alpha2')
scan.consume('script.mts', 'perf058Alpha3 _perf058Alpha perf058Alpha$ 42$perf058 é__perf058')
assert.deepEqual(scan.rows.filter(r => !r.outside).map(r => r.ident), ['perf058Alpha', 'perf058Alpha2'])
assert.deepEqual(scan.rows.filter(r => !r.outside && r.inHome <= 1).map(r => r.ident), ['perf058Alpha'])
