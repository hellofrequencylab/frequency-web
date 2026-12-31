import { mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { expect, it, vi } from 'vitest'
import * as repo from './lib/repo-file.mjs'
import { compilerArgs, planCommand } from './lib/compiler-startup-args.mjs'

it('discards a source replaced during a repository read', () => {
  const dir = mkdtempSync('scripts/reader-')
  const file = dir + '/input.mjs'
  const source = "import ts from 'typescript'"
  const read = repo.readRepoText
  const reader = vi.spyOn(repo, 'readRepoText').mockImplementation((name, options) => {
    const text = read(name, options)
    renameSync(dir + '/new.mjs', file)
    return text
  })
  try {
    writeFileSync(file, source)
    writeFileSync(dir + '/new.mjs', 'export const result = 1')
    const plan = planCommand('node ' + file)
    const args = [file]
    if (process.platform !== 'win32' && compilerArgs(args, source) !== args) {
      expect(reader).toHaveBeenCalledTimes(1)
    }
    expect(plan).toEqual({ args: process.platform === 'win32' ? null : args, renderBytes: 0 })
  } finally {
    reader.mockRestore()
    rmSync(dir, { recursive: true, force: true })
  }
})
