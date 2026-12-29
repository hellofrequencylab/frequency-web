import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { expect, it } from 'vitest'
import { createExportIndex } from './dead-exports.mjs'

// Independent reference from the report before PERF-058.
function compare(names: string[], sources: [string, string][]) {
  const declared = new Map<string, string | null>(names.map(name => [name, 'home.ts']))
  declared.set('perf058Duplicate', null)
  const { rows, consume } = createExportIndex(declared)
  for (const [path, text] of sources) consume(path, text)
  const tokens: { path: string; matches: string[] }[] = sources.map(([path, text]) => ({ path, matches: text.match(/[A-Za-z_$][\w$]*/g) ?? [] }))
  const expected = names.filter(name => !tokens.some(t => t.path !== 'home.ts' && t.matches.includes(name)))
  const summary = rows.filter(r => !r.outside).map(({ ident, inHome }) => [ident, inHome])
  expect(summary).toEqual(expected.map(name => [name, tokens
    .filter(t => t.path === 'home.ts')
    .reduce((n, t) => n + t.matches.filter(token => token === name).length, 0)]))
}

it('matches ASCII token boundaries through digits, non-ASCII characters, NULs and very long words', () => {
  const names = ['_perf058', '$perf058', 'perf058', 'perf058X', 'Perf058', 'perf058$', 'perf0589', 'perf058_']
  const home: [string, string] = ['home.ts', names.join(' ') + ' perf058 perf0589 perf058_']
  const consumer: [string, string] = ['other.mts',
    'p' + 'a'.repeat(130000) + 'perf058$ 001_perf058\x00$perf058 💡Perf058é xperf058X 22perf0589 perf058_X']
  compare(names, [home, consumer])
  compare(names, [consumer, home])
})

it('uses exact equality through bucket collisions and independent consecutive scans', () => {
  // Aa and BB have equal 31-based hashes. Every name below shares a bucket.
  const names = ['perf058AaAa', 'perf058BBAa', 'perf058AaBB', 'perf058BBBB']
  for (const external of [names, [names[1], names[3]], [names[0]], []]) {
    compare(names, [['home.ts', names.join(' ')], ['other.yml', external.join('\n')]])
  }
})

it('retains the short-walk failure even with --all', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'perf058-'))
  try {
    const report = spawnSync(process.execPath, [resolve('scripts/maintenance/dead-exports.mjs'), '--all'], { cwd, encoding: 'utf8' })
    expect(report.status).toBe(1)
    expect(report.stderr).toContain('only 0 files walked')
    expect(report.stdout).toBe('')
  } finally { rmSync(cwd, { recursive: true, force: true }) }
})
