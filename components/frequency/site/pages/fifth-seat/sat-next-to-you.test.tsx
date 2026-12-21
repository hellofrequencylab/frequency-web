import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { SeatPersonCard } from '@/lib/fifth-seat/core'
import { SatNextToYou } from './sat-next-to-you'

const ALEX: SeatPersonCard = { name: 'Alex R', handle: 'alex-r', avatarUrl: null }
const JORDAN: SeatPersonCard = { name: 'Jordan', handle: 'jordan-k', avatarUrl: 'https://example.supabase.co/storage/v1/object/public/avatars/jordan.jpg#fp=30,68' }
const SAM: SeatPersonCard = { name: 'Sam', handle: 'sam-w', avatarUrl: null }

const render = (people: SeatPersonCard[], unnamed = 0) => renderToStaticMarkup(<SatNextToYou people={people} unnamed={unnamed} />)
/** The words a person reads, one entry per element that holds text. */
const words = (html: string) =>
  html
    .replace(/<[^>]+>/g, '\n')
    .replace(/&#x27;/g, "'")
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
const names = (html: string) => [...html.matchAll(/<li class="fst-person">.*?<span>([^<]*)<\/span><\/li>/g)].map((m) => m[1])

describe('SatNextToYou', () => {
  it('names only the people it was given, in the order given', () => {
    const html = render([JORDAN, ALEX, SAM])
    expect(names(html)).toEqual(['Jordan', 'Alex R', 'Sam'])
    expect(html.match(/<li /g)).toHaveLength(3)
    expect(names(render([SAM]))).toEqual(['Sam'])
  })

  it('draws the list with the class names the page styles', () => {
    expect(render([ALEX])).toBe(
      '<section class="fst-card"><h3 class="fst-card-title">Who sat next to you</h3>' +
        '<p class="fst-card-note">Here&#x27;s who reserved a seat through your link.</p>' +
        '<ul class="fst-people"><li class="fst-person"><span class="fst-avatar" aria-hidden="true">AR</span><span>Alex R</span></li></ul>' +
        '</section>',
    )
  })

  it('shows a photo as decoration beside the name, with the crop the person chose', () => {
    const img = render([JORDAN]).match(/<img [^>]*>/)?.[0] ?? ''
    expect(img).toContain('class="fst-avatar"')
    expect(img).toContain('alt=""')
    expect(img).toContain('object-position:30% 68%')
    // The crop travels as a style. The address the image is fetched from ends at the file name.
    expect(img).toContain('jordan.jpg&amp;w=')
    expect(img).not.toMatch(/fp=|%23/)
  })

  it('shows initials when there is no photo, kept from a screen reader so the name is read once', () => {
    expect(render([ALEX])).toContain('<span class="fst-avatar" aria-hidden="true">AR</span><span>Alex R</span>')
  })

  it('adds one line for people who keep their profile private, and no name for them', () => {
    const html = render([ALEX, JORDAN], 2)
    expect(names(html)).toEqual(['Alex R', 'Jordan'])
    expect(words(html).at(-1)).toBe('And 2 more who keep their profile private.')
    expect(words(render([ALEX], 1)).at(-1)).toBe('And 1 more who keeps their profile private.')
    expect(words(render([ALEX], 1204)).at(-1)).toBe('And 1,204 more who keep their profile private.')
  })

  it('says it in one sentence, with no list, when everyone keeps their profile private', () => {
    const one = render([], 1)
    expect(one).not.toContain('<ul')
    expect(words(one)).toEqual(['Who sat next to you', '1 person reserved a seat through your link and keeps their profile private.'])
    expect(words(render([], 3))).toEqual(['Who sat next to you', '3 people reserved a seat through your link and keep their profile private.'])
  })

  it('says one gentle line when nobody has reserved through the link yet: no list, no number', () => {
    const html = render([], 0)
    expect(html).toBe(
      '<section class="fst-card"><h3 class="fst-card-title">Who sat next to you</h3>' +
        '<p class="fst-card-note">When someone reserves a seat through your link, you&#x27;ll see them here.</p></section>',
    )
    expect(words(html).join(' ')).not.toMatch(/\d/)
  })

  it('treats a count that is not a count as nobody', () => {
    for (const notACount of [-1, 0.5, Number.NaN]) {
      expect(words(render([ALEX], notACount))).toEqual(['Who sat next to you', "Here's who reserved a seat through your link.", 'AR', 'Alex R'])
    }
  })

  it('never ranks or scores: no numbered list, no total, no badge, nothing beside a name', () => {
    const html = render([ALEX, JORDAN, SAM])
    expect(html).not.toMatch(/<ol|<progress|<meter|badge|rank|score/i)
    expect(words(html).join(' ')).not.toMatch(/\d/)
    // Everything a person reads: the heading, one line, then each name (with initials where there is no photo).
    expect(words(html)).toEqual(['Who sat next to you', "Here's who reserved a seat through your link.", 'AR', 'Alex R', 'Jordan', 'S', 'Sam'])
  })

  it('opens nothing: no link, no button, and no handle on the page', () => {
    const html = render([ALEX, JORDAN, SAM], 2)
    expect(html).not.toMatch(/<a |href=|<button|<form/)
    for (const person of [ALEX, JORDAN, SAM]) expect(html).not.toContain(person.handle)
  })

  it('asks nobody to bring more people', () => {
    for (const html of [render([], 0), render([ALEX], 0), render([ALEX], 2), render([], 2)]) {
      expect(words(html).join(' ')).not.toMatch(/invite|share|bring|more people|keep going|so far|only|yet\b|!/i)
    }
  })
})
