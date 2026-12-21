import { describe, expect, it } from 'vitest'
import { PLATFORM_POSTAL_LINE } from '@/lib/email-studio/postal'
import { SITE_URL } from '@/lib/site'
import { FIFTH_SEAT_PATH } from './core'
import type { ReservationEmailInput } from './notify'
import { buildReservationEmail } from './reservation-email'

// The words of the one email a reservation sends (LIVE-4602), read the way a person reads them: the subject,
// the page with its tags taken off, and the plain-text part. Nothing here queues or sends anything.

const PAGE = `${SITE_URL}${FIFTH_SEAT_PATH}`
// Where the email's two links to the page point: through sign-in, which sends the reader on to their seat.
const SEAT = `${SITE_URL}/sign-in?next=${FIFTH_SEAT_PATH}`
const LINK = `${PAGE}?by=AAAAAAAAQACAAAAAAAAAAQ`

type Parts = Omit<ReservationEmailInput, 'profileId' | 'to'>
const alone: Parts = { name: 'Alex', inviteUrl: LINK, inviteLive: true, inviterName: null }
const invited: Parts = { ...alone, inviterName: 'Jordan' }
const early: Parts = { ...alone, inviteLive: false }
const EVERY_CASE: Parts[] = [alone, invited, early, { ...invited, inviteLive: false }]

const NOT_LIVE = 'Your link starts working on the day reservations open to everyone.'

/** Every word a mail client could show: the title, the inbox preview line, the card and the footer. The
 *  style block, the comments and the tags come off, and the entities turn back into characters. */
function words(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/g, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&zwnj;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim()
}

/** The open email as a person reads it: the card and the footer, without the title or the hidden preview line. */
function shown(html: string): string {
  return words(html.replace(/<head>[\s\S]*?<\/head>/, ' ').replace(/<div style="display:none[\s\S]*?<\/div>/, ' '))
}

describe('the reservation email', () => {
  it('has one plain subject, and the page and the text both carry the personal link', () => {
    const e = buildReservationEmail(alone)
    expect(e.subject).toBe('Your seat is reserved: the Fifth Seat')
    expect(e.subject).not.toMatch(/https?:|[\r\n<>]/)
    expect(shown(e.html)).toContain(`Your link ${LINK}`)
    expect(e.text).toContain(`Your link: ${LINK}`)
    // The inbox preview line is its own sentence, inside the length the layout standard asks for.
    const preview = 'You are in. A free place in line for the First 500, and your own link.'
    expect(e.html).toContain(preview)
    expect(preview.length).toBeGreaterThanOrEqual(40)
    expect(preview.length).toBeLessThanOrEqual(90)
  })

  it('says its six things in order: you are in, what a reservation is, the link, what comes next, how to let go, the legal line', () => {
    const order = [
      'You are in, Alex.',
      'Your seat is reserved.',
      'A reservation is a place in line for the First 500, and a two-week head start when seats open.',
      'It is free, it took no money, and it asks nothing of you.',
      'Sit next to me',
      LINK,
      'Anyone who reserves through your link sits next to you. It shows who sat next to whom, and it earns nobody anything.',
      'What happens next',
      'You will get one more email from us, on the day seats open. Nothing else is sent because you reserved.',
      'Changed your mind? You can let your seat go at any time on the Fifth Seat page',
      'The Fifth Seat is a plan for a California cooperative that has not been formed yet. A reservation is not a purchase. Nothing is for sale today.',
    ]
    const e = buildReservationEmail(alone)
    for (const out of [shown(e.html), e.text]) {
      const at = order.map((sentence) => out.indexOf(sentence))
      expect(at.every((i) => i >= 0), out).toBe(true)
      expect([...at].sort((a, b) => a - b)).toEqual(at)
    }
  })

  it('says the same thing in plain text as on the page, in every case', () => {
    for (const parts of EVERY_CASE) {
      const e = buildReservationEmail(parts)
      const page = shown(e.html)
      for (const line of e.text.split('\n').filter(Boolean)) {
        // A text line that ends in an address is a label on the page, with the address behind it or under it.
        expect(page, line).toContain(line.replace(/: https?:\/\/\S+$/, ''))
      }
    }
  })

  it('names the inviter only when there is one, and never guesses a pronoun', () => {
    const without = buildReservationEmail(alone)
    const withOne = buildReservationEmail(invited)
    for (const out of [shown(withOne.html), withOne.text]) {
      expect(out).toContain('Your seat is reserved. You are sitting next to Jordan.')
      expect(out).not.toMatch(/\b(he|she|him|her|his|hers)\b/i)
    }
    for (const out of [shown(without.html), without.text]) expect(out).not.toMatch(/sitting next to/)
    expect(buildReservationEmail({ ...alone, inviterName: '   ' }).text).not.toMatch(/sitting next to/)
  })

  it('says the link starts working on opening day only while it does not work yet', () => {
    const live = buildReservationEmail(alone)
    const notYet = buildReservationEmail(early)
    for (const out of [shown(notYet.html), notYet.text]) expect(out).toContain(NOT_LIVE)
    for (const out of [shown(live.html), live.text]) expect(out).not.toMatch(/starts working/)
    // The link itself is printed either way.
    expect(notYet.text).toContain(`Your link: ${LINK}`)
  })

  it('escapes a name with markup in it, and keeps names out of the subject and out of every address', () => {
    const e = buildReservationEmail({ ...alone, name: '<img src=x onerror=alert(1)>', inviterName: 'Jordan <b>&</b> "Co"' })
    expect(e.html).not.toContain('<img src=x')
    expect(e.html).not.toContain('<b>&</b>')
    expect(e.html).toContain('You are in, &lt;img src=x onerror=alert(1)&gt;.')
    expect(e.html).toContain('You are sitting next to Jordan &lt;b&gt;&amp;&lt;/b&gt; &quot;Co&quot;.')
    // Plain text has no markup to break, so it shows the name as it was typed.
    expect(e.text).toContain('You are in, <img src=x onerror=alert(1)>.')
    expect(e.subject).toBe(buildReservationEmail(alone).subject)
    const addresses = [...e.html.matchAll(/(?:href|src)="([^"]*)"/g)].map((m) => m[1])
    expect(addresses.length).toBeGreaterThan(0)
    for (const address of addresses) expect(address).not.toMatch(/onerror|Jordan/)
  })

  it('cuts a typed name to one bounded line, and greets plainly when there is none', () => {
    const e = buildReservationEmail({ ...alone, name: 'Alex\r\nBcc: someone@example.test\u0000', inviterName: 'J'.repeat(300) })
    const lines = e.text.split('\n')
    expect(lines[2]).toBe('You are in, Alex Bcc: someone@example.test.')
    expect(lines[4].length).toBeLessThanOrEqual('Your seat is reserved. You are sitting next to .'.length + 80)
    // The headline is set large, so the name in it is held shorter.
    const long = buildReservationEmail({ ...alone, name: 'A'.repeat(300) })
    expect(long.text.split('\n')[2].length).toBeLessThanOrEqual('You are in, .'.length + 40)
    // The cut never lands inside an emoji: half of one is broken text.
    const wave = buildReservationEmail({ ...alone, name: `${'A'.repeat(38)}\u{1F30A}BBBBB` })
    expect(wave.text.split('\n')[2]).toBe(`You are in, ${'A'.repeat(38)}\u{1F30A}\u2026.`)
    expect(() => encodeURIComponent(wave.text + wave.html)).not.toThrow()
    for (const name of ['', '   ']) {
      const plain = buildReservationEmail({ ...alone, name })
      expect(plain.text.split('\n')[2]).toBe('You are in.')
      expect(shown(plain.html)).toContain('The Fifth Seat You are in. Your seat is reserved.')
    }
  })

  it('uses none of the six words, in any form, in the subject, the page or the text', () => {
    const SIX = /invest|dividend|equit|profit|shareholder|\breturn/i
    for (const parts of EVERY_CASE) {
      const e = buildReservationEmail(parts)
      for (const out of [e.subject, words(e.html), e.text]) expect(out).not.toMatch(SIX)
    }
  })

  it('has no em dash and no en dash, in the subject, the page or the text', () => {
    for (const parts of EVERY_CASE) {
      const e = buildReservationEmail(parts)
      for (const out of [e.subject, e.html, e.text]) expect(out).not.toMatch(/[\u2014\u2013]/)
    }
  })

  it('names no cost, no day and no amount, and none of the words a reservation must not use', () => {
    for (const parts of EVERY_CASE) {
      const e = buildReservationEmail(parts)
      for (const out of [e.subject, words(e.html), e.text]) {
        expect(out).not.toMatch(/[$%€£!]/)
        expect(out).not.toMatch(/\bmembers?\b|\bmembership|found(?:ing|er)|\bco-?op\b|\bround\b|\bprice|\bcost/i)
        // No hurry is put on anyone: nothing counts down and nothing runs out.
        expect(out).not.toMatch(/hurry|last chance|running out|miss out|act now|don.t wait|only \w+ (?:left|remain)|while \w+ last/i)
        // The one number is the name of the First 500, once the addresses and the postal line are set aside.
        const bare = out.replaceAll(LINK, '').replaceAll(SEAT, '').replaceAll(PAGE, '').replaceAll(PLATFORM_POSTAL_LINE, '').replaceAll('the First 500', '')
        expect(bare).not.toMatch(/\d/)
      }
    }
  })

  it('has one button, to the page, and prints the personal link as text to copy', () => {
    const e = buildReservationEmail(alone)
    expect(e.html.match(/data-fq="fq-btn"/g)).toHaveLength(1)
    expect(/<a href="([^"]+)"[^>]*>See your seat<\/a>/.exec(e.html)?.[1]).toBe(SEAT)
    expect(e.html).not.toContain(`href="${LINK}"`)
    expect(e.text).toContain(`See your seat: ${SEAT}`)
    expect(e.text).toContain(`the Fifth Seat page: ${SEAT}`)
    // Both go through sign-in, back to the page and nowhere else: a reader who opens their mail signed out
    // would otherwise meet "not found" while reservations are closed, or the first-visit view once open.
    expect(SEAT).toBe(`${SITE_URL}/sign-in?next=/fifth-seat`)
    expect(e.html).not.toContain(`href="${PAGE}"`)
    for (const out of [e.html, e.text]) expect(out).not.toMatch(/[?&]email=/)
    // Gmail clips a long email; the layout standard keeps one under 60 KB.
    expect(e.html.length).toBeLessThan(60_000)
  })

  it('says why it was sent, prints the postal line, and offers no unsubscribe control', () => {
    const e = buildReservationEmail(alone)
    for (const out of [shown(e.html), e.text]) {
      expect(out).toContain('You are getting this note because you reserved a seat on the Fifth Seat page.')
      expect(out).toContain(PLATFORM_POSTAL_LINE)
      expect(out).not.toMatch(/unsubscribe/i)
    }
    expect(e.html).not.toMatch(/unsubscribe/i)
  })
})
