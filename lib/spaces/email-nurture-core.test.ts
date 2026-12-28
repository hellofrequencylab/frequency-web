import { describe, it, expect } from 'vitest'
import { NURTURE_ID_PREFIX, nurtureIdOf } from './email-nurture-core'

describe('nurtureIdOf (EMAIL-203)', () => {
  const id = '0b8f3c1e-1111-4222-8333-444455556666'
  it('reads a series id out of an app sequence id', () => {
    expect(nurtureIdOf(`${NURTURE_ID_PREFIX}${id}`)).toBe(id)
  })
  it('leaves a Space sequence id alone', () => {
    expect(nurtureIdOf(id)).toBeNull()
  })
  it('refuses a series id that is not a uuid', () => {
    expect(nurtureIdOf(`${NURTURE_ID_PREFIX}../x`)).toBeNull()
  })
})
