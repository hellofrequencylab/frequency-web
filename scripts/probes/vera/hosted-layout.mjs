import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const path = 'app/(main)/settings/notifications/layout-memory.test.ts'
assert.match(readFileSync(path, 'utf8'), /hosted editor shares only its own preset/)
execFileSync(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', '--maxWorkers=1', path], { stdio: 'inherit' })
