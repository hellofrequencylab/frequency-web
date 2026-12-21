import { isValidElement } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// The Fifth Seat route (LIVE-4600): a closed page says "not found" in the head and in the body, an open one
// asks search engines to leave it alone, and a personal link counts as opened once, for a person, and never
// for a preview, a prefetch or the page's own button sending someone back.

const state = vi.hoisted(() => ({
  page: { access: 'closed' } as Record<string, unknown>,
  caller: null as null | { id: string },
  headers: {} as Record<string, string>,
  loads: [] as Array<{ by: string | null }>,
  opened: [] as Array<{ viewerId: string | null }>,
  later: [] as Array<() => unknown>,
  callerReads: 0,
}))
const nav = vi.hoisted(() => {
  class NotFound extends Error {}
  return { NotFound }
})

vi.mock('@/lib/fifth-seat/reserve-flow', () => ({
  loadFifthSeatPage: async (input: { by: string | null }) => {
    state.loads.push(input)
    return state.page
  },
  recordInviteOpened: async (input: { viewerId: string | null }) => {
    state.opened.push(input)
  },
}))
vi.mock('@/lib/auth', () => ({
  getCallerProfile: async () => {
    state.callerReads += 1
    return state.caller
  },
}))
vi.mock('next/headers', () => ({ headers: async () => new Headers(state.headers) }))
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new nav.NotFound()
  },
}))
// after() only schedules: the work is kept here and run by the test, as Next runs it after the response.
vi.mock('next/server', () => ({
  after: (work: () => unknown) => {
    state.later.push(work)
  },
}))
vi.mock('@/components/frequency/site/pages/fifth-seat/frequency-fifth-seat', () => ({ FrequencyFifthSeat: () => null }))

import FifthSeatPage, { generateMetadata } from './page'

const PERSON = { 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1' }

function openPage(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    access: 'open',
    reservationsOpen: true,
    viewer: 'visitor',
    seat: null,
    inviteCode: null,
    inviter: null,
    linkOpened: false,
    invite: null,
    count: null,
    satNextTo: null,
    joinHref: '/join?next=%2Ffifth-seat',
    ...over,
  }
}

const search = (query: Record<string, string | string[]> = {}) => ({ searchParams: Promise.resolve(query) })

async function runLater(): Promise<void> {
  for (const work of state.later) await work()
}

beforeEach(() => {
  state.page = { access: 'closed' }
  state.caller = null
  state.headers = { ...PERSON }
  state.loads = []
  state.opened = []
  state.later = []
  state.callerReads = 0
})

describe('a closed page', () => {
  it('answers not found from the body', async () => {
    await expect(FifthSeatPage(search({ by: 'CODE' }))).rejects.toBeInstanceOf(nav.NotFound)
  })

  it('answers not found from the head too, so no title or description names the page', async () => {
    await expect(generateMetadata(search({ by: 'CODE' }))).rejects.toBeInstanceOf(nav.NotFound)
  })

  it('records nothing and schedules nothing', async () => {
    await expect(FifthSeatPage(search({ by: 'CODE' }))).rejects.toBeInstanceOf(nav.NotFound)
    expect(state.later).toEqual([])
    expect(state.opened).toEqual([])
  })
})

describe('an open page', () => {
  it('asks search engines not to index or follow it, and carries its own card copy', async () => {
    state.page = openPage()
    const meta = await generateMetadata(search())
    expect(meta.robots).toEqual({ index: false, follow: false })
    expect(meta.title).toBe('The Fifth Seat')
    expect(typeof meta.description).toBe('string')
    expect(meta.openGraph).toMatchObject({ title: 'The Fifth Seat', description: meta.description })
    expect(meta.twitter).toMatchObject({ title: 'The Fifth Seat', description: meta.description })
    // The address a person shares carries their own code: the preview must not replace it.
    expect(meta.openGraph).not.toHaveProperty('url')
    expect(meta.alternates).toBeUndefined()
  })

  it('reads the page with the code from the address and nothing else', async () => {
    state.page = openPage()
    await FifthSeatPage(search({ by: 'CODE', notice: 'retry', other: 'x' }))
    await FifthSeatPage(search({ by: ['FIRST', 'SECOND'] }))
    await FifthSeatPage(search())
    expect(state.loads).toEqual([{ by: 'CODE' }, { by: 'FIRST' }, { by: null }])
  })

  it('renders the kit component with the page data and a known notice only', async () => {
    state.page = openPage()
    const known = await FifthSeatPage(search({ notice: 'retry' }))
    const unknown = await FifthSeatPage(search({ notice: 'anything a stranger typed' }))
    expect(isValidElement(known) && isValidElement(unknown)).toBe(true)
    expect((known as { props: Record<string, unknown> }).props).toEqual({ data: state.page, notice: 'retry' })
    expect((unknown as { props: Record<string, unknown> }).props).toEqual({ data: state.page, notice: null })
  })
})

describe('counting a personal link as opened', () => {
  it('records one open for a signed-out person, after the response, naming nobody', async () => {
    state.page = openPage({ linkOpened: true, inviteCode: 'CODE' })
    await FifthSeatPage(search({ by: 'CODE' }))
    expect(state.opened).toEqual([])
    expect(state.later).toHaveLength(1)
    await runLater()
    expect(state.opened).toEqual([{ viewerId: null }])
    // A visitor has no profile, so the session is not read a second time for one.
    expect(state.callerReads).toBe(0)
  })

  it('records the signed-in viewer it read during the render', async () => {
    state.page = openPage({ linkOpened: true, inviteCode: 'CODE', viewer: 'member' })
    state.caller = { id: 'profile-jordan' }
    await FifthSeatPage(search({ by: 'CODE' }))
    await runLater()
    expect(state.opened).toEqual([{ viewerId: 'profile-jordan' }])
  })

  it('records nothing when the link was not opened by someone else', async () => {
    state.page = openPage({ linkOpened: false })
    await FifthSeatPage(search({ by: 'CODE' }))
    expect(state.later).toEqual([])
  })

  it.each([
    ['a link preview', { 'user-agent': 'facebookexternalhit/1.1' }],
    ['a scripted client', { 'user-agent': 'curl/8.4.0' }],
    ['a request with no user agent', {}],
    ['a router prefetch', { ...PERSON, 'next-router-prefetch': '1' }],
    ['a browser prefetch', { ...PERSON, 'sec-purpose': 'prefetch;prerender' }],
  ])('records nothing for %s', async (_label, headers) => {
    state.page = openPage({ linkOpened: true, inviteCode: 'CODE' })
    state.headers = headers
    await FifthSeatPage(search({ by: 'CODE' }))
    expect(state.later).toEqual([])
  })

  it('records nothing when one of the page\'s own buttons sent the person back', async () => {
    state.page = openPage({ linkOpened: true, inviteCode: 'CODE', viewer: 'member' })
    state.caller = { id: 'profile-jordan' }
    await FifthSeatPage(search({ by: 'CODE', notice: 'retry' }))
    expect(state.later).toEqual([])
  })
})
