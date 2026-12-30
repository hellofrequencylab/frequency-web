import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { expect, it } from 'vitest'

const repo = join(__dirname, '..')
const workflow = readFileSync(join(repo, '.github/workflows/db-tests-fallback.yml'), 'utf8')
const sparse = workflow.split('sparse-checkout: |')[1]!.split('sparse-checkout-cone-mode:')[0]!.trim().split(/\s+/)
// Run the actual decision, isolated from the network, GitHub credentials and status posting.
const decision = workflow.split('sed \'s/^/  /\' /tmp/changed.txt')[1]!.split('\n      #')[0]!
  .replace(/^          /gm, '').replaceAll('/tmp/changed.txt', '"$LIST"')

function check(files: string | null, fault?: 'missing' | 'broken' | 'exit' | 'token') {
  const root = mkdtempSync(join(tmpdir(), 'db-fallback-'))
  const trusted = join(root, '.trusted-base')
  try {
    for (const path of sparse) {
      if (fault === 'missing' && path.endsWith('/invoked-directly.mjs')) continue
      mkdirSync(dirname(join(trusted, path)), { recursive: true })
      copyFileSync(join(repo, path), join(trusted, path))
    }
    if (fault === 'broken') writeFileSync(join(trusted, '.github/workflows/db-tests.yml'), 'no paths')
    if (fault === 'exit') writeFileSync(join(trusted, 'scripts/db-paths.mjs'), 'process.exit(1)')
    if (fault === 'token') {
      const file = join(trusted, 'scripts/db-paths.mjs')
      writeFileSync(file, readFileSync(file, 'utf8') + '\nif (process.env.GH_TOKEN) process.exit(9)\n')
    }
    const list = join(root, 'files')
    const output = join(root, 'output')
    if (files !== null) writeFileSync(list, files)
    writeFileSync(output, '')
    const result = spawnSync('bash', ['-euo', 'pipefail', '-c', decision], {
      cwd: root,
      env: { NODE_ENV: 'test', PATH: process.env.PATH, GH_TOKEN: 'test-only', LIST: list, GITHUB_OUTPUT: output },
      encoding: 'utf8',
    })
    expect(result.error).toBeUndefined()
    return { status: result.status, output: readFileSync(output, 'utf8').trim() }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

it.each([
  'supabase/migrations/20270408110000_space_qr_switch.sql',
  'README.md\nsupabase/tests/deep/example.sql',
  '.github/workflows/db-tests.yml',
])('leaves %s to the real database job', (files) => {
  expect(check(files)).toEqual({ status: 0, output: 'db=true' })
})

it('allows a docs-only fallback without exposing the token', () => {
  expect(check('docs/example.md', 'token')).toEqual({ status: 0, output: 'db=false' })
})

it.each(['missing', 'broken', 'exit'] as const)('fails closed on %s', (fault) => {
  const result = check('supabase/migrations/example.sql', fault)
  expect(result.status).toBeGreaterThan(0)
  expect(result.output).toBe('')
})

it('refuses to certify absent or blank file lists', () => {
  for (const files of [null, '  \n']) {
    const result = check(files)
    expect(result.status).toBeGreaterThan(0)
    expect(result.output).toBe('')
  }
})
