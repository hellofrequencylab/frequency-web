import { describe, expect, it } from 'vitest'
import { isSandboxRow, SANDBOX_COLUMN, sandboxSlug, withoutSandboxes } from './sandbox'

describe('sandbox Spaces', () => {
  it('builds a safe slug from a handle', () => {
    expect(sandboxSlug('Emily.R')).toBe('sandbox-emily-r')
    expect(sandboxSlug('  ')).toBe('sandbox-teammate')
  })
  it('reads the marker, and treats a row without it as a real Space', () => {
    expect(isSandboxRow({ is_sandbox: true })).toBe(true)
    expect(isSandboxRow({ is_sandbox: false })).toBe(false)
    expect(isSandboxRow({})).toBe(false)
    expect(isSandboxRow(null)).toBe(false)
  })
  it('filters a spaces read on the marker column', () => {
    const calls: [string, boolean][] = []
    const q = { eq(c: string, v: boolean) { calls.push([c, v]); return this } }
    expect(withoutSandboxes(q)).toBe(q)
    expect(calls).toEqual([[SANDBOX_COLUMN, false]])
  })
})
