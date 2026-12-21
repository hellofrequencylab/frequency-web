import jsQR from 'jsqr'
import { renderToStaticMarkup } from 'react-dom/server'
import sharp from 'sharp'
import { afterEach, describe, expect, it, vi } from 'vitest'

// The card draws its code with the repo's own renderer. The real one runs here; the wrapper only lets a
// test see what it was asked to draw.
vi.mock('@/lib/qr/render-styled', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/qr/render-styled')>()
  return { ...real, renderStyledQrSvg: vi.fn(real.renderStyledQrSvg) }
})

import { renderStyledQrSvg } from '@/lib/qr/render-styled'
import { SitNextToMe } from './sit-next-to-me'
import { InvitedBy } from './invited-by'

const LINK = 'https://example.test/fifth-seat?by=D4-tW9nLRp-hZXCGdyiVDg'
const OPENING_DAY = 'It starts working on the day reservations open to everyone.'
const WHAT_IT_IS = 'The link shows who sat next to whom, and it earns nobody anything. No points, no prizes.'
const PHOTO = 'https://example.test/storage/v1/object/public/avatars/alex/avatar.jpg?t=1'

/** What a person reads: the markup with its tags taken out. */
const words = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
const card = (live: boolean, url = LINK) => renderToStaticMarkup(<SitNextToMe url={url} live={live} />)
const codeSrc = (html: string) => /<img src="(data:image\/svg\+xml,[^"]+)"/.exec(html)?.[1] ?? null
/** What a camera reads off the picture. 72 dots an inch draws it at the card's own 240 pixels; half and double are a small and a large screen. */
async function scan(src: string, dotsPerInch: number): Promise<string | null> {
  const svg = decodeURIComponent(src.replace('data:image/svg+xml,', ''))
  const { data, info } = await sharp(Buffer.from(svg), { density: dotsPerInch }).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  return jsQR(new Uint8ClampedArray(data), info.width, info.height)?.data ?? null
}

afterEach(() => {
  vi.mocked(renderStyledQrSvg).mockClear()
  vi.restoreAllMocks()
})

describe('InvitedBy', () => {
  it('names the inviter in one line, written around them', () => {
    const html = renderToStaticMarkup(<InvitedBy inviter={{ name: 'Alex', handle: 'alexr', avatarUrl: null }} />)
    expect(words(html)).toBe('A Alex says: sit next to me.')
    expect(html).toMatch(/^<div class="fst-card"><p class="fst-person">/)
    expect(html).toContain('<b>Alex</b> says: sit next to me.')
    // No guess at a pronoun, and nothing shown beyond the name: no handle, no link to follow.
    expect(words(html)).not.toMatch(/\b(he|she|they|him|her|his|hers|them|their|theirs)\b/i)
    expect(html).not.toContain('alexr')
    expect(html).not.toMatch(/<a\b/)
  })

  it('shows the photo as decoration beside the name, cropped where its owner chose', () => {
    const html = renderToStaticMarkup(<InvitedBy inviter={{ name: 'Alex', handle: 'alexr', avatarUrl: `${PHOTO}#fp=30,68` }} />)
    const img = /<img[^>]*>/.exec(html)?.[0] ?? ''
    expect(img).toContain('class="fst-avatar"')
    expect(img).toContain('alt=""')
    expect(img).toContain(encodeURIComponent(PHOTO))
    expect(img).toContain('object-position:30% 68%')
    expect(img).not.toContain('fp%3D')
    expect(words(html)).toBe('Alex says: sit next to me.')
  })

  it('shows initials when there is no photo, hidden from a screen reader that already hears the name', () => {
    const html = renderToStaticMarkup(<InvitedBy inviter={{ name: 'Jordan Lee', handle: 'jordan', avatarUrl: null }} />)
    expect(html).toContain('<span class="fst-avatar" aria-hidden="true">JL</span>')
    expect(html).not.toMatch(/<img\b/)
  })

  it('falls back to initials when the stored photo address is not one this site shows', () => {
    for (const avatarUrl of ['javascript:alert(1)', 'not a link', '//example.test/a.jpg', 'https://example.test/a.jpg" onerror="x']) {
      const html = renderToStaticMarkup(<InvitedBy inviter={{ name: 'Alex', handle: 'alexr', avatarUrl }} />)
      expect(html).not.toMatch(/<img\b/)
      expect(html).toContain('<span class="fst-avatar" aria-hidden="true">A</span>')
    }
  })

  it('uses the handle only when there is no name, and says nothing when there is neither', () => {
    const handleOnly = renderToStaticMarkup(<InvitedBy inviter={{ name: '  ', handle: 'robin', avatarUrl: null }} />)
    expect(words(handleOnly)).toBe('R @robin says: sit next to me.')
    expect(renderToStaticMarkup(<InvitedBy inviter={{ name: '', handle: ' ', avatarUrl: null }} />)).toBe('')
  })

  it('shows a name as text, whatever it holds', () => {
    const html = renderToStaticMarkup(<InvitedBy inviter={{ name: 'Alex <b>bold</b>', handle: 'alexr', avatarUrl: null }} />)
    expect(html).toContain('<b>Alex &lt;b&gt;bold&lt;/b&gt;</b> says: sit next to me.')
  })
})

describe('SitNextToMe', () => {
  it('names the link, shows it as text, and offers a copy button', () => {
    const html = card(true)
    expect(html).toMatch(/^<div class="fst-card"><h2 class="fst-card-title">Sit next to me<\/h2>/)
    expect(html).toContain(`<p class="fst-link" translate="no">${LINK}</p>`)
    expect(html).toContain('<div class="fst-actions"><button type="button" class="btn fq-iri-btn">Copy link</button></div>')
    // The Share button waits for a browser that can share: the server sends none.
    expect(html).not.toContain('Share')
    expect(html).toContain('role="status"')
  })

  it('says when the link starts working while it is not live, and only then', () => {
    expect(words(card(false))).toContain(`Your link is not working yet. ${OPENING_DAY}`)
    expect(words(card(true))).not.toContain('not working yet')
    expect(words(card(true))).not.toContain(OPENING_DAY)
  })

  it('draws a code of the plain link itself, with words for anyone who cannot see it', () => {
    const html = card(true)
    // The renderer was asked to draw exactly the link the holder shares: no redirect, no short link, no extra tag.
    expect(vi.mocked(renderStyledQrSvg).mock.calls).toEqual([[LINK, expect.objectContaining({ logo: null, moduleShape: 'square', margin: 4 }), 240]])
    expect(html).toMatch(/<div class="fst-qr"><img src="data:image\/svg\+xml,[^"]+" alt="A code that opens your link when a phone camera reads it\." width="240" height="240"\/><\/div>/)
    expect(words(html)).toContain('In person, show this code. A phone camera reads it and opens your link.')

    // The picture is self-contained: nothing in it loads from anywhere or runs.
    const svg = decodeURIComponent((codeSrc(html) ?? '').replace('data:image/svg+xml,', ''))
    expect(svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/)
    expect(svg).not.toMatch(/<image|<script|<a\b|href=|url\(/)
    // A different link is a different picture.
    expect(codeSrc(card(true, LINK.replace('D4-', 'E4-')))).not.toBe(codeSrc(html))
  })

  it('draws a code that reads back as exactly the link, small or large', async () => {
    const src = codeSrc(card(true)) ?? ''
    // The same address every time, with nothing added to it and nothing in front of it.
    for (const dotsPerInch of [36, 72, 144]) expect(await scan(src, dotsPerInch)).toBe(LINK)
    // Another holder's card reads back as that holder's link, not this one.
    const other = LINK.replace('D4-tW9nLRp-hZXCGdyiVDg', 'fJ5meXQlQN6US-B_wfkK5w')
    expect(await scan(codeSrc(card(true, other)) ?? '', 72)).toBe(other)
  })

  it('says what the link is and is not, and offers nothing for sharing it', () => {
    for (const live of [true, false]) {
      const html = card(live)
      const read = `${words(html.replace(/ src="data:[^"]*"/, ''))} ${/alt="([^"]*)"/.exec(html)?.[1] ?? ''}`
      expect(read.split(WHAT_IT_IS)).toHaveLength(2)
      // Outside the one sentence that says there is nothing to gain, no word of gain appears at all.
      const rest = read.replace(WHAT_IT_IS, ' ')
      expect(rest).not.toMatch(
        /\b(rewards?|bonus(es)?|prizes?|points?|earn(s|ed|ing)?|win(s|ning|ners?)?|credits?|perks?|gifts?|zaps?|badges?|streaks?|leaderboards?|rank(s|ed|ing)?|scores?|cash|payouts?|money)\b/i,
      )
    }
  })

  it('puts no address on the page but the link itself, and no link to follow', () => {
    const html = card(false).replace(/ src="data:[^"]*"/, '')
    expect(html).not.toMatch(/<a\b/)
    expect(html.match(/https?:\/\/[^\s<"]+/g)).toEqual([LINK])
  })

  it('still shows the link when its code cannot be drawn, and says so in the log', () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    const tooLong = `https://example.test/fifth-seat?by=${'A'.repeat(5000)}`
    const html = card(true, tooLong)
    expect(html).toContain(tooLong)
    expect(html).toContain('Copy link')
    expect(html).not.toContain('fst-qr')
    expect(words(html)).not.toContain('show this code')
    expect(logged).toHaveBeenCalledTimes(1)
  })
})
