import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { FifthSeatPageOpen } from '@/lib/fifth-seat/reserve-flow'

// The Fifth Seat page body (LIVE-4600), one render per state. The four blocks that belong to other files are
// replaced by plain markers, so this proves what THIS file does with them (where each one goes, and what it is
// handed) whatever they grow into.

vi.mock('@/app/fifth-seat/actions', () => ({
  reserveSeatAction: async () => {},
  releaseSeatAction: async () => {},
}))
// The header override reads the site shell's context, which a bare render does not have.
vi.mock('@/components/frequency/site/shell/site-page', () => ({ SitePage: () => null }))
vi.mock('@/components/analytics/track-provider', () => ({ trackClient: () => {} }))
vi.mock('./invited-by', async () => {
  const { createElement } = await import('react')
  return {
    InvitedBy: ({ inviter }: { inviter: { name: string } }) => createElement('div', { 'data-seam': 'invited-by' }, inviter.name),
  }
})
vi.mock('./sit-next-to-me', async () => {
  const { createElement } = await import('react')
  return {
    SitNextToMe: ({ url, live }: { url: string; live: boolean }) =>
      createElement('div', { 'data-seam': 'sit-next-to-me', 'data-url': url, 'data-live': String(live) }),
  }
})
vi.mock('./sat-next-to-you', async () => {
  const { createElement } = await import('react')
  return {
    SatNextToYou: ({ people, unnamed }: { people: { name: string }[]; unnamed: number }) =>
      createElement('div', { 'data-seam': 'sat-next-to-you', 'data-people': people.map((p) => p.name).join(','), 'data-unnamed': unnamed }),
  }
})
vi.mock('./seat-counter', async () => {
  const { createElement } = await import('react')
  return {
    SeatCounter: ({ count }: { count: number | null }) =>
      count === null ? null : createElement('div', { 'data-seam': 'seat-counter' }, String(count)),
  }
})

import { FrequencyFifthSeat } from './frequency-fifth-seat'
import type { SeatNotice } from './seat-page-notice'

function page(over: Partial<FifthSeatPageOpen> = {}): FifthSeatPageOpen {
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

const holder = (over: Partial<FifthSeatPageOpen> = {}) =>
  page({
    viewer: 'holder',
    // 8:30 in the evening of December 21 in the home time zone, already the 22nd in UTC.
    seat: { status: 'reserved', reservedAt: '2026-12-22T04:30:00Z' },
    invite: { url: 'https://example.test/fifth-seat?by=MINE', live: true },
    satNextTo: { people: [{ name: 'Jordan', handle: 'jordan', avatarUrl: null }], unnamed: 2 },
    ...over,
  })

const render = (data: FifthSeatPageOpen, notice: SeatNotice | null = null) =>
  renderToStaticMarkup(<FrequencyFifthSeat data={data} notice={notice} />)

/**
 * What a person reads: the markup without its tags, with the few entities React writes turned back. Script blocks
 * go first, whole: beside a form that posts to the server React writes a small helper script, and its code is not
 * copy.
 */
const words = (html: string) =>
  html
    .replace(/<script\b[\s\S]*?<\/script>/g, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')

const LEGAL = 'The Fifth Seat is a plan for a California cooperative that has not been formed yet.'

describe('a visitor (signed out)', () => {
  const html = render(page())

  it('gets a plain link to join and come back, not a form', () => {
    expect(html).toMatch(/<a\b[^>]*href="\/join\?next=%2Ffifth-seat"[^>]*>Reserve my seat<\/a>/)
    expect(html).not.toContain('<form')
    expect(html).not.toContain('<button')
  })

  it('is told what the account is for and that it is free', () => {
    const text = words(html)
    expect(text).toContain('A real seat at the table.')
    expect(text).toContain('You reserve with a free Frequency account, so every reservation is a real person.')
    expect(text).toContain("It's free, with no money and no card.")
  })

  it('carries the personal link through the join address and shows who invited them above the headline', () => {
    const invited = render(
      page({ inviteCode: 'CODE', inviter: { name: 'Alex', handle: 'alex', avatarUrl: null }, joinHref: '/join?next=%2Ffifth-seat%3Fby%3DCODE' }),
    )
    expect(invited).toMatch(/<a\b[^>]*href="\/join\?next=%2Ffifth-seat%3Fby%3DCODE"[^>]*>Reserve my seat<\/a>/)
    expect(invited).toContain('<div data-seam="invited-by">Alex</div>')
    expect(invited.indexOf('data-seam="invited-by"')).toBeLessThan(invited.indexOf('<h1'))
    expect(html).not.toContain('data-seam="invited-by"')
  })
})

describe('a signed-in person without a seat', () => {
  it('gets one form with one button, and no link to join', () => {
    const html = render(page({ viewer: 'member' }))
    expect(html.match(/<form\b/g)).toHaveLength(1)
    expect(html).toMatch(/<button\b[^>]*type="submit"[^>]*>Reserve my seat<\/button>/)
    expect(html).not.toContain('/join?next=')
    expect(html).not.toContain('name="by"')
  })

  it('sends the code of the link they arrived on with the form, and only that', () => {
    const html = render(page({ viewer: 'member', inviteCode: 'CODE' }))
    expect(html).toContain('<input type="hidden" name="by" value="CODE"/>')
    expect(html.match(/<input\b/g)).toHaveLength(1)
  })

  it('words the button as coming back when they let a seat go earlier', () => {
    const html = render(page({ viewer: 'member', seat: { status: 'released', reservedAt: '2026-12-01T18:00:00Z' } }))
    const text = words(html)
    expect(html).toMatch(/<button\b[^>]*>Reserve my seat again<\/button>/)
    expect(text).toContain('You let your seat go')
    expect(text).toContain('Reserving again puts you back in line, starting today.')
    expect(text).not.toContain("You're in.")
  })
})

describe('a holder', () => {
  const html = render(holder())
  const text = words(html)

  it('reads "You\'re in." with the day they reserved, in the home time zone', () => {
    expect(html).toMatch(/<h1\b[^>]*>You&#x27;re in\.<\/h1>/)
    expect(text).toContain("You've held your place in line since December 21, 2026.")
  })

  it('sees their own link, handed over exactly as the page data gave it', () => {
    expect(html).toContain('<div data-seam="sit-next-to-me" data-url="https://example.test/fifth-seat?by=MINE" data-live="true"></div>')
    expect(render(holder({ invite: { url: 'https://example.test/fifth-seat?by=MINE', live: false } }))).toContain('data-live="false"')
  })

  it('sees who sat next to them, named and unnamed', () => {
    expect(html).toContain('<div data-seam="sat-next-to-you" data-people="Jordan" data-unnamed="2"></div>')
  })

  it('has no Reserve button and a quiet two-tap way to let the seat go', () => {
    expect(html).not.toMatch(/>Reserve my seat( again)?</)
    expect(html).toMatch(/<details class="fst-release"><summary\b[^>]*>Let my seat go<\/summary>/)
    expect(html).toMatch(/<button\b[^>]*type="submit"[^>]*>Yes, let my seat go<\/button>/)
    expect(text).toContain('Letting go gives up your place in line.')
  })

  it('never warns that letting go could close the page to them: a seat on record keeps it open', () => {
    // lib/fifth-seat/core.ts pageAccess answers a person with a seat in any status, so the old warning
    // ("you may not be able to open this page again") would be untrue.
    for (const state of [holder(), holder({ reservationsOpen: false })]) {
      expect(words(render(state))).not.toMatch(/open this page again|not be able to/i)
    }
  })

  it('offers no way out for a seat that is past the reserved step', () => {
    const paid = render(holder({ seat: { status: 'paid', reservedAt: '2026-12-22T04:30:00Z' } }))
    expect(paid).not.toContain('fst-release')
    expect(paid).not.toContain('<form')
  })

  it('offers one quiet link to their own profile', () => {
    expect(html).toMatch(/<a\b[^>]*href="\/settings\/profile"[^>]*>Add your town and a photo<\/a>/)
  })
})

describe('the count', () => {
  it('is nowhere on the page while there is none to show', () => {
    for (const data of [page(), page({ viewer: 'member' }), holder()]) {
      const html = render(data)
      expect(html).not.toContain('data-seam="seat-counter"')
      // The page states no number of people or seats in its own words either.
      expect(words(html)).not.toMatch(/\d[\d,]*\s+(people|seats|reservations)/i)
    }
  })

  it('is shown once, in every state, when there is one', () => {
    for (const data of [page({ count: 1204 }), page({ viewer: 'member', count: 1204 }), holder({ count: 1204 })]) {
      expect(render(data).match(/<div data-seam="seat-counter">1204<\/div>/g)).toHaveLength(1)
    }
  })
})

describe('while reservations are closed to most people', () => {
  const CLOSED = "Reservations aren't open to everyone yet."

  it('says so in one small line, and says nothing once they are open', () => {
    expect(words(render(page({ reservationsOpen: false })))).toContain(CLOSED)
    expect(words(render(holder({ reservationsOpen: false })))).toContain(CLOSED)
    expect(words(render(page()))).not.toContain(CLOSED)
  })
})

describe('a notice from one of the buttons', () => {
  const RETRY = "We couldn't save your seat just then"
  const KEPT = "We couldn't let your seat go just then"
  const SLOW = 'That was a lot of taps in a short time.'

  it('becomes one plain line, marked as an alert', () => {
    const html = render(page({ viewer: 'member' }), 'retry')
    expect(html).toMatch(/<p class="fst-card fst-alert" role="alert">/)
    expect(words(html)).toContain(RETRY)
    expect(render(page({ viewer: 'member' }))).not.toContain('role="alert"')
  })

  it('is dropped when it no longer fits what the page shows', () => {
    // The seat was saved after all (a second tap, another tab): no "we couldn't save your seat" over "You're in."
    expect(words(render(holder(), 'retry'))).not.toContain(RETRY)
    // The seat is already let go: no "it's still yours" over a page that says it is not.
    expect(words(render(page({ viewer: 'member' }), 'kept'))).not.toContain(KEPT)
    expect(words(render(holder(), 'kept'))).toContain(KEPT)
  })

  it('says to slow down in any state', () => {
    for (const data of [page(), page({ viewer: 'member' }), holder()]) expect(words(render(data, 'slow'))).toContain(SLOW)
  })
})

describe('every state', () => {
  // Between them these put every sentence the page owns on the page at least once.
  const states: Array<[string, FifthSeatPageOpen, SeatNotice | null]> = [
    ['visitor', page(), null],
    ['visitor, slowed down', page(), 'slow'],
    ['signed in', page({ viewer: 'member' }), null],
    ['signed in, seat not saved', page({ viewer: 'member' }), 'retry'],
    ['came back', page({ viewer: 'member', seat: { status: 'released', reservedAt: '2026-12-01T18:00:00Z' } }), null],
    ['holder', holder(), null],
    ['holder, seat not let go', holder(), 'kept'],
    ['holder while reservations are closed', holder({ reservationsOpen: false }), null],
  ]

  it.each(states)('keeps the story, the five questions and the legal line (%s)', (_name, data, notice) => {
    const html = render(data, notice)
    const text = words(html)
    for (const beat of ['What a seat is', 'Who keeps the charter', "What a reservation is, and isn't", 'What happens next']) {
      expect(text).toContain(beat)
    }
    expect(html.match(/<summary>/g)).toHaveLength(5)
    expect(text).toContain(LEGAL)
    expect(html.match(/<h1\b/g)).toHaveLength(1)
  })

  it.each(states)('uses no long dash and no exclamation mark (%s)', (_name, data, notice) => {
    const text = words(render(data, notice))
    expect(text).not.toMatch(/[\u2014\u2013]/)
    expect(text).not.toContain('!')
  })

  // The six words this page may never use, in any form, and the name it never mentions. What is checked here is
  // the text a person is shown, so no word of code can be mistaken for one of them.
  it.each(states)('never says a word the page must not say (%s)', (_name, data, notice) => {
    const text = words(render(data, notice))
    expect(text).not.toMatch(/invest|dividend|equity|profit|shareholder|\breturn/i)
    expect(text).not.toMatch(/first\s+well/i)
  })

  // Nothing a person is shown puts a figure on a seat or speaks of money coming back to anyone.
  it.each(states)('names no amount and no share of anything (%s)', (_name, data, notice) => {
    const text = words(render(data, notice))
    expect(text).not.toMatch(/[$\u20ac\u00a3%]/)
    expect(text).not.toMatch(/\b(price|cost of|payouts?|patronage|stake|percent|share of|value)\b/i)
  })
})
