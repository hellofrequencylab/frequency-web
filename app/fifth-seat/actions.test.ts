import { beforeEach, describe, expect, it, vi } from 'vitest'

// The two buttons on the Fifth Seat page (LIVE-4600). What a reservation writes is proven in
// lib/fifth-seat/reserve-flow.test.ts; this file proves the thin part on top of it: each answer from the
// flow sends the person to the right place, and the only thing the browser can hand the flow is the
// personal link's code.

const flow = vi.hoisted(() => ({
  reserve: vi.fn(),
  release: vi.fn(),
  limit: vi.fn(),
  user: null as null | { id: string },
  forwardedFor: '203.0.113.9, 10.0.0.1' as string | null,
}))
const nav = vi.hoisted(() => {
  /** Every path the action marked changed, in order. */
  const markedChanged: string[] = []
  class Redirected extends Error {
    /** What had been marked changed at the moment the person was sent on. */
    readonly markedFirst: string[]
    constructor(readonly to: string) {
      super(`redirected to ${to}`)
      this.markedFirst = [...markedChanged]
    }
  }
  class NotFound extends Error {}
  return { Redirected, NotFound, markedChanged }
})

vi.mock('@/lib/fifth-seat/reserve-flow', () => ({ reserveForViewer: flow.reserve, releaseForViewer: flow.release }))
vi.mock('@/lib/rate-limit', () => ({ rateLimitOk: flow.limit }))
vi.mock('@/lib/auth', () => ({ getCachedUser: async () => flow.user }))
vi.mock('next/cache', () => ({
  revalidatePath: (path: string) => {
    nav.markedChanged.push(path)
  },
}))
vi.mock('next/headers', () => ({
  headers: async () => new Headers(flow.forwardedFor ? { 'x-forwarded-for': flow.forwardedFor } : {}),
}))
// The real redirect() and notFound() stop the action by throwing. These do the same, so a test also proves
// nothing runs after them.
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new nav.Redirected(to)
  },
  notFound: () => {
    throw new nav.NotFound()
  },
}))

import { releaseSeatAction, reserveSeatAction } from './actions'

/** Where an action sends the person: the address it redirects to, or `not-found`. */
async function landing(run: Promise<void>): Promise<string> {
  try {
    await run
  } catch (error) {
    if (error instanceof nav.Redirected) return error.to
    if (error instanceof nav.NotFound) return 'not-found'
    throw error
  }
  throw new Error('the action finished without sending the person anywhere')
}

/** What an action had marked changed when it sent the person on. */
async function markedBeforeLeaving(run: Promise<void>): Promise<string[]> {
  try {
    await run
  } catch (error) {
    if (error instanceof nav.Redirected) return error.markedFirst
    if (error instanceof nav.NotFound) return [...nav.markedChanged]
    throw error
  }
  throw new Error('the action finished without sending the person anywhere')
}

function form(fields: Record<string, string | Blob> = {}): FormData {
  const data = new FormData()
  for (const [name, value] of Object.entries(fields)) data.set(name, value)
  return data
}

beforeEach(() => {
  vi.clearAllMocks()
  nav.markedChanged.length = 0
  flow.user = { id: 'auth-alex' }
  flow.forwardedFor = '203.0.113.9, 10.0.0.1'
  flow.limit.mockResolvedValue(true)
  flow.reserve.mockResolvedValue({ status: 'reserved', created: true })
  flow.release.mockResolvedValue({ released: true })
})

describe('the Reserve button', () => {
  it('sends a new holder to the page without the code they arrived on', async () => {
    expect(await landing(reserveSeatAction(form({ by: 'CODE' })))).toBe('/fifth-seat')
  })

  it('treats a second press by a holder the same way: no error, the page they already have', async () => {
    flow.reserve.mockResolvedValue({ status: 'reserved', created: false })
    expect(await landing(reserveSeatAction(form({ by: 'CODE' })))).toBe('/fifth-seat')
  })

  it('sends a signed-out person to the join address the flow gave, untouched', async () => {
    flow.user = null
    flow.reserve.mockResolvedValue({ status: 'signed_out', joinHref: '/join?next=%2Ffifth-seat%3Fby%3DCODE' })
    expect(await landing(reserveSeatAction(form({ by: 'CODE' })))).toBe('/join?next=%2Ffifth-seat%3Fby%3DCODE')
  })

  it('answers not found when reservations are closed for this person', async () => {
    flow.reserve.mockResolvedValue({ status: 'closed' })
    expect(await landing(reserveSeatAction(form({ by: 'CODE' })))).toBe('not-found')
  })

  it('goes back to the same link with a short notice when the seat could not be saved', async () => {
    flow.reserve.mockResolvedValue({ status: 'unavailable' })
    expect(await landing(reserveSeatAction(form({ by: 'CODE' })))).toBe('/fifth-seat?by=CODE&notice=retry')
    expect(await landing(reserveSeatAction(form()))).toBe('/fifth-seat?notice=retry')
  })

  it('hands the flow the code and nothing else, whatever the form carries', async () => {
    await landing(reserveSeatAction(form({ by: 'CODE', profileId: 'someone-else', invitedBy: 'someone-else', notice: 'retry' })))
    expect(flow.reserve).toHaveBeenCalledTimes(1)
    expect(flow.reserve.mock.calls[0]).toEqual([{ by: 'CODE' }])
  })

  it('passes the code through exactly as it arrived', async () => {
    await landing(reserveSeatAction(form({ by: ' aB-9_x ' })))
    expect(flow.reserve.mock.calls[0]).toEqual([{ by: ' aB-9_x ' }])
  })

  it('reads a missing, empty or non-text code as no code', async () => {
    await landing(reserveSeatAction(form()))
    await landing(reserveSeatAction(form({ by: '' })))
    await landing(reserveSeatAction(form({ by: new Blob(['CODE']) })))
    expect(flow.reserve.mock.calls).toEqual([[{ by: null }], [{ by: null }], [{ by: null }]])
  })

  it('escapes whatever it puts back on the address', async () => {
    flow.reserve.mockResolvedValue({ status: 'unavailable' })
    const to = await landing(reserveSeatAction(form({ by: 'a b&notice=slow\r\nx' })))
    expect(to.startsWith('/fifth-seat?by=')).toBe(true)
    expect(to).not.toMatch(/[\r\n ]/)
    expect(new URL(to, 'https://example.test').searchParams.get('notice')).toBe('retry')
  })

  it('turns away too many taps before the flow is asked anything', async () => {
    flow.limit.mockResolvedValue(false)
    expect(await landing(reserveSeatAction(form({ by: 'CODE' })))).toBe('/fifth-seat?by=CODE&notice=slow')
    expect(flow.reserve).not.toHaveBeenCalled()
  })

  it('counts a signed-in tap per person, so a room on one network is never one limit', async () => {
    await landing(reserveSeatAction(form()))
    expect(flow.limit).toHaveBeenCalledWith('fifth_seat_reserve', 'person:auth-alex', 6, '10 m')
  })

  it('counts a signed-out tap per address', async () => {
    flow.user = null
    flow.reserve.mockResolvedValue({ status: 'signed_out', joinHref: '/join?next=%2Ffifth-seat' })
    await landing(reserveSeatAction(form()))
    expect(flow.limit).toHaveBeenCalledWith('fifth_seat_reserve', 'address:203.0.113.9', 30, '10 m')

    flow.forwardedFor = null
    await landing(reserveSeatAction(form()))
    expect(flow.limit).toHaveBeenLastCalledWith('fifth_seat_reserve', 'address:unknown', 30, '10 m')
  })
})

describe('the page a press comes back to', () => {
  // A browser that is already on the page's address keeps showing it as it was before the press unless
  // the page is marked changed before the person is sent back. Seen in a real browser: the seat was let
  // go in the record and the page still said "You're in."
  it('is marked changed before every way back to it, so it never shows what was true before the press', async () => {
    const ways: Array<[string, () => Promise<void>]> = [
      ['a new seat', () => reserveSeatAction(form({ by: 'CODE' }))],
      ['a seat they already hold', () => (flow.reserve.mockResolvedValue({ status: 'reserved', created: false }), reserveSeatAction(form()))],
      ['a seat that could not be saved', () => (flow.reserve.mockResolvedValue({ status: 'unavailable' }), reserveSeatAction(form()))],
      ['too many reserve presses', () => (flow.limit.mockResolvedValue(false), reserveSeatAction(form()))],
      ['a seat let go', () => (flow.limit.mockResolvedValue(true), releaseSeatAction(form()))],
      ['nothing to let go', () => (flow.release.mockResolvedValue({ released: false }), releaseSeatAction(form()))],
      ['too many let-go presses', () => (flow.limit.mockResolvedValue(false), releaseSeatAction(form()))],
    ]
    for (const [way, press] of ways) {
      nav.markedChanged.length = 0
      expect(await markedBeforeLeaving(press()), way).toEqual(['/fifth-seat'])
    }
  })

  it('is left alone when the person is sent to join, or the page is not there for them', async () => {
    flow.reserve.mockResolvedValue({ status: 'signed_out', joinHref: '/join?next=%2Ffifth-seat' })
    expect(await markedBeforeLeaving(reserveSeatAction(form()))).toEqual([])
    flow.reserve.mockResolvedValue({ status: 'closed' })
    expect(await markedBeforeLeaving(reserveSeatAction(form()))).toEqual([])
  })
})

describe('the "let my seat go" button', () => {
  it('lets the seat go and comes back to the page, on the same link when there was one', async () => {
    expect(await landing(releaseSeatAction(form()))).toBe('/fifth-seat')
    expect(await landing(releaseSeatAction(form({ by: 'CODE' })))).toBe('/fifth-seat?by=CODE')
    expect(flow.release).toHaveBeenCalledTimes(2)
  })

  it('names nobody: the flow finds the person from the session', async () => {
    await landing(releaseSeatAction(form({ by: 'CODE', profileId: 'someone-else' })))
    expect(flow.release.mock.calls[0]).toEqual([])
  })

  it('says so, with a short notice, when nothing was let go', async () => {
    flow.release.mockResolvedValue({ released: false })
    expect(await landing(releaseSeatAction(form()))).toBe('/fifth-seat?notice=kept')
  })

  it('turns away too many taps before anything is let go', async () => {
    flow.limit.mockResolvedValue(false)
    expect(await landing(releaseSeatAction(form()))).toBe('/fifth-seat?notice=slow')
    expect(flow.release).not.toHaveBeenCalled()
    expect(flow.limit).toHaveBeenCalledWith('fifth_seat_release', 'person:auth-alex', 6, '10 m')
  })
})
