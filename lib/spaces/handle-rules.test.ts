import { describe, expect, it } from 'vitest'
import { checkNewHandle, cleanNewHandle, isReservedSpaceHandle } from './handle-rules'
import { movedSpacePath, restAfterSpaceSlug } from './slug-history'

describe('checkNewHandle (LIVE-3145)', () => {
  it('accepts a good handle and cleans it first', () => {
    expect(checkNewHandle('  @ConsciousCopperArmory ', 'emmanuel')).toEqual({ ok: true, handle: 'consciouscopperarmory' })
    expect(cleanNewHandle('My Space')).toBe('myspace')
  })
  it('refuses the same handle, a bad shape and reserved words', () => {
    expect(checkNewHandle('emmanuel', 'emmanuel').ok).toBe(false)
    expect(checkNewHandle('a', 'x').ok).toBe(false)
    expect(checkNewHandle('-bad', 'x').ok).toBe(false)
    expect(checkNewHandle('bad--handle', 'x').ok).toBe(false)
    expect(checkNewHandle('x'.repeat(41), 'y').ok).toBe(false)
    expect(checkNewHandle('www', 'x').ok).toBe(false)
    expect(checkNewHandle('new', 'x').ok).toBe(false)
    expect(isReservedSpaceHandle('directory')).toBe(true)
    expect(isReservedSpaceHandle('hq')).toBe(false)
  })
})

describe('old handle paths (LIVE-3145)', () => {
  it('keeps the page under the new handle', () => {
    expect(movedSpacePath('new-one')).toBe('/spaces/new-one')
    expect(movedSpacePath('new-one', '/spotlight')).toBe('/spaces/new-one/spotlight')
    expect(restAfterSpaceSlug('/spaces/emmanuel/events', 'emmanuel')).toBe('/events')
    expect(restAfterSpaceSlug('/spaces/emmanuel', 'emmanuel')).toBe('')
    expect(restAfterSpaceSlug('/spaces/emmanuelle/events', 'emmanuel')).toBe('')
  })
})
