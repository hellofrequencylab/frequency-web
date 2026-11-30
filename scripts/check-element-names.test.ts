import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// The check:element-names ratchet (LIVE-2600, ADR-1998) runs in the test context, so a new block in a named family that
// draws no layout root, or names an element twice, fails a pull request. Families join NAMED in that script as they are named.
describe('element names', () => {
  it('every block in a named family draws one layout root and names its elements once each', () => {
    const run = spawnSync(process.execPath, [fileURLToPath(new URL('./check-element-names.mjs', import.meta.url))], { encoding: 'utf8', timeout: 60_000 })
    expect(run.stderr).toBe('')
    expect(run.status).toBe(0)
    expect(run.stdout).toMatch(/check:element-names: \d+ block\(s\)/)
  }, 70_000)
})
