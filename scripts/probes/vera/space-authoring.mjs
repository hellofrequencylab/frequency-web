import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

for (const builder of ['node', 'profile']) {
  const source = readFileSync('components/entity-blocks/' + builder + '-page-builder.tsx', 'utf8')
  assert.ok(source.includes('<VeraSpaceAuthoring'), builder + ' Space editor must offer native authoring')
}
execFileSync(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', '--maxWorkers=1', 'components/entity-blocks/vera-space-authoring.test.tsx'], { stdio: 'inherit' })
