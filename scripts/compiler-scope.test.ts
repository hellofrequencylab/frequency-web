import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { expect, it } from 'vitest'
import { planCommand } from './lib/compiler-startup-args.mjs'

for (const kind of ['internal', 'external']) {
  it('keeps the ordinary launch for an ' + kind + ' link in the script directory chain', () => {
    const dir = mkdtempSync('scripts/scope-')
    const target = mkdtempSync(kind === 'internal' ? 'scripts/target-' : join(tmpdir(), 'target-'))
    try {
      writeFileSync(join(target, 'fixture.mjs'), "import ts from 'typescript'")
      symlinkSync(resolve(target), join(dir, 'linked'), 'junction')
      const path = dir + '/linked/fixture.mjs'
      expect(planCommand('node ' + path)).toEqual({
        args: process.platform === 'win32' ? null : [path],
        renderBytes: 0,
      })
    } finally {
      rmSync(dir, { recursive: true, force: true })
      rmSync(target, { recursive: true, force: true })
    }
  })
}
