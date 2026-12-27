import { describe, expect, it } from 'vitest'
import { conditionTarget } from './drip-condition'

// EMAIL-167: a check sends nothing; a yes jumps to skip_to (or ends), a no keeps going.
const s = (step_order: number, skip_to: number | null = null) => ({ step_order, skip_to })
const enabled = [s(1), s(2), s(3, 5), s(4), s(5)]

describe('condition step (EMAIL-167)', () => {
  it('a yes skips to the email it names', () => {
    expect(conditionTarget(enabled, enabled[2], true)?.step_order).toBe(5)
  })
  it('a no keeps going', () => {
    expect(conditionTarget(enabled, enabled[2], false)?.step_order).toBe(4)
  })
  it('a yes with nowhere to go ends the sequence', () => {
    expect(conditionTarget([s(1), s(2, null)], s(2, null), true)).toBeNull()
  })
})
