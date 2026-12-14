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

describe('reserved test addresses (LIVE-3782)', () => {
  it('knows the seeded fakes and the reserved names', async () => {
    const { isReservedTestAddress } = await import('./sandbox')
    expect(isReservedTestAddress('maya@example.test')).toBe(true)
    expect(isReservedTestAddress('A@Studio.Example.TEST')).toBe(true)
    expect(isReservedTestAddress('x@foo.invalid')).toBe(true)
    expect(isReservedTestAddress('x@example.com')).toBe(true)
    expect(isReservedTestAddress('x@mail.example.org')).toBe(true)
    expect(isReservedTestAddress('daniel@frequencylocal.com')).toBe(false)
    expect(isReservedTestAddress('x@testing.com')).toBe(false)
    expect(isReservedTestAddress('x@myexample.com')).toBe(false)
    expect(isReservedTestAddress('not-an-address')).toBe(false)
    expect(isReservedTestAddress(null)).toBe(false)
  })
})
