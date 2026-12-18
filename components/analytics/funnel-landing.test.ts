// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { onFirstHumanSign } from './funnel-landing'

describe('onFirstHumanSign (LIVE-4524)', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('does not fire for a page that only loads', () => {
    const fire = vi.fn()
    const stop = onFirstHumanSign(fire)
    vi.advanceTimersByTime(9_000)
    expect(fire).not.toHaveBeenCalled()
    stop()
  })

  it('fires once on the first tap, and never again', () => {
    const fire = vi.fn()
    onFirstHumanSign(fire)
    window.dispatchEvent(new Event('pointerdown'))
    window.dispatchEvent(new Event('scroll'))
    vi.advanceTimersByTime(20_000)
    expect(fire).toHaveBeenCalledTimes(1)
  })

  it('fires after ten seconds in view', () => {
    const fire = vi.fn()
    onFirstHumanSign(fire)
    vi.advanceTimersByTime(10_000)
    expect(fire).toHaveBeenCalledTimes(1)
  })

  it('a stopped watch never fires', () => {
    const fire = vi.fn()
    const stop = onFirstHumanSign(fire)
    stop()
    window.dispatchEvent(new Event('keydown'))
    vi.advanceTimersByTime(20_000)
    expect(fire).not.toHaveBeenCalled()
  })
})
