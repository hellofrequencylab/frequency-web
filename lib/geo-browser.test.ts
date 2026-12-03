import { afterEach, describe, expect, it, vi } from 'vitest'
import { getBrowserPosition } from './geo-browser'

describe('getBrowserPosition', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('settles to null when the permission prompt is never answered', async () => {
    vi.useFakeTimers()
    // A geolocation that never calls back: the dismissed or ignored iPhone prompt.
    vi.stubGlobal('navigator', { geolocation: { getCurrentPosition: () => {} } })
    const p = getBrowserPosition(1000)
    vi.advanceTimersByTime(1001)
    await expect(p).resolves.toBeNull()
  })

  it('returns the position when the browser answers', async () => {
    vi.stubGlobal('navigator', {
      geolocation: { getCurrentPosition: (ok: (p: unknown) => void) => ok({ coords: { latitude: 33.1, longitude: -117.3 } }) },
    })
    await expect(getBrowserPosition()).resolves.toEqual({ lat: 33.1, lng: -117.3 })
  })

  it('returns null when location is denied', async () => {
    vi.stubGlobal('navigator', { geolocation: { getCurrentPosition: (_ok: unknown, fail: () => void) => fail() } })
    await expect(getBrowserPosition()).resolves.toBeNull()
  })
})
