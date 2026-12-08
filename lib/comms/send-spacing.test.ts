import { describe, expect, it } from 'vitest'
import { SEND_SPACING_HOURS, spacingHoldUntil } from './send-spacing'

const NOW = new Date('2026-12-09T16:30:00Z')
const h = (n: number) => new Date(NOW.getTime() + n * 3_600_000).toISOString()

describe('spacingHoldUntil (EMAIL-116)', () => {
  it('lets a step go when nothing was sent and nothing is coming', () => {
    expect(spacingHoldUntil(NOW, [], [])).toBeNull()
  })

  it('lets a step go when the last email is older than the gap', () => {
    expect(spacingHoldUntil(NOW, [h(-SEND_SPACING_HOURS - 1)])).toBeNull()
  })

  it('holds a step until the gap after the latest recent email', () => {
    expect(spacingHoldUntil(NOW, [h(-50), h(-10), null, 'garbage'])?.toISOString()).toBe(h(SEND_SPACING_HOURS - 10))
  })

  it('lets a scheduled campaign win: the step waits until the gap after it', () => {
    // A Deal drawer nudge on Thu Dec 10 against the Fri Dec 11 Creator Beta send.
    expect(spacingHoldUntil(NOW, [], [h(40)])?.toISOString()).toBe(h(40 + SEND_SPACING_HOURS))
  })

  it('ignores a scheduled send further out than the gap', () => {
    expect(spacingHoldUntil(NOW, [], [h(SEND_SPACING_HOURS + 1)])).toBeNull()
  })

  it('takes the later of a recent send and an upcoming one', () => {
    expect(spacingHoldUntil(NOW, [h(-5)], [h(20)])?.toISOString()).toBe(h(20 + SEND_SPACING_HOURS))
  })
})
