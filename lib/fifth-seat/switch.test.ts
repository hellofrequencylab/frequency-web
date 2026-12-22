import { afterEach, describe, expect, it, vi } from 'vitest'
import { fifthSeatReserveOpen } from './switch'

// The Fifth Seat switch (LIVE-4604). Reservations stay closed unless the variable says open on purpose:
// a blank line in an env file, a typo or any other word leaves the page closed.

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('the reservation switch', () => {
  it('is closed when the variable is blank, which is how .env.example ships it', () => {
    vi.stubEnv('FIFTH_SEAT_RESERVE_OPEN', '')
    expect(fifthSeatReserveOpen()).toBe(false)
  })

  it.each(['1', 'true', 'on', ' ON ', 'True'])('is open for %j', (value) => {
    vi.stubEnv('FIFTH_SEAT_RESERVE_OPEN', value)
    expect(fifthSeatReserveOpen()).toBe(true)
  })

  it.each(['0', 'false', 'off', 'yes', 'open'])('stays closed for %j', (value) => {
    vi.stubEnv('FIFTH_SEAT_RESERVE_OPEN', value)
    expect(fifthSeatReserveOpen()).toBe(false)
  })

  it('reads the variable when it is asked, not when the module loads', () => {
    vi.stubEnv('FIFTH_SEAT_RESERVE_OPEN', '')
    expect(fifthSeatReserveOpen()).toBe(false)
    vi.stubEnv('FIFTH_SEAT_RESERVE_OPEN', '1')
    expect(fifthSeatReserveOpen()).toBe(true)
  })
})
