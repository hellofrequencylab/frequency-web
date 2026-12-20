import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

const author = readFileSync('components/builder/vera/vera-authoring.tsx', 'utf8')
assert.ok(author.includes('<VeraLayoutMemory'), 'Both editors must offer the same explicit preset controls')
execFileSync(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', '--maxWorkers=1',
  'components/builder/vera/vera-layout-memory.test.tsx',
  'app/(main)/settings/notifications/layout-memory.test.ts'], { stdio: 'inherit' })
