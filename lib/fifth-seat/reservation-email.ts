// THE RESERVATION EMAIL, THE WORDS (LIVE-4602). Pure: plain parts in, a send-ready subject, html and text
// out. No database, no queue, no clock, so the stock catalog (lib/email-samples/catalog.ts) and the tests
// read the same email the sender ships. Who gets it, and how often, is lib/fifth-seat/notify.ts.
//
// WHAT KIND OF MAIL THIS IS. The receipt for something the reader just did: they reserved. It goes out once
// per person and asks for nothing. The footer says why they got it and carries no unsubscribe control,
// because there is no list here to leave: a reservation allows this note and one more on the day seats
// open. The way out is to let the seat go, and the note links to the page where that is done.
//
// WHAT IT SAYS, IN ORDER. You are in. What a reservation is. Your own link and what it is for. What happens
// next. How to change your mind. One small legal line. It stops there: no second ask, no other product, no
// day for when seats open, and no number beyond the name of the First 500 and the two-week head start.
//
// NAMES. `name` and `inviterName` are display names people typed. Each is cut to one line and escaped before
// it reaches markup, and neither goes into the subject, a link or a header. `inviteUrl` is built by our own
// code (lib/fifth-seat/invite.ts) and is escaped all the same. The inviter is named, never given a pronoun.
//
// ONE BUTTON. It opens the reader's own seat on the Fifth Seat page. The personal link is printed as text,
// not as a second button, so it can be copied, and so a link that does not work yet is never the thing to tap.
//
// THE BUTTON GOES THROUGH SIGN-IN. Mail is often opened in a browser the reader is not signed in on. Signed
// out, the page cannot know them: while reservations are closed to most people it answers "not found", and
// once they are open it shows the first-visit view with a Reserve button, as if the reservation had not
// worked. So both links to the page ask the sign-in page to send the reader on to it. A reader who is
// already signed in passes straight through and never sees the form (app/sign-in/page.tsx).
//
// VOICE (docs/CONTENT-VOICE.md): warm, plain, short, no em dashes. The owner approves every word before the
// switch goes on (docs/RUNBOOKS.md, "Fifth Seat reservations"), so every sentence sits in the block below.

import {
  emailButton,
  emailFacts,
  emailKicker,
  emailPostalAddress,
  emailSection,
  emailShell,
  escapeHtml,
  EMAIL_H1,
  EMAIL_INK,
  EMAIL_MUTED,
  EMAIL_P,
  EMAIL_RULE,
} from '@/lib/email'
import { SITE_URL } from '@/lib/site'
import { palette } from '@/lib/theme/palette'
import { FIFTH_SEAT_PATH } from './core'
import type { ReservationEmailInput } from './notify'

/** What the words need. The holder's id and address stay with the sender: the once-only key and the To line. */
type ReservationEmailParts = Omit<ReservationEmailInput, 'profileId' | 'to'>

interface ReservationEmail {
  subject: string
  html: string
  text: string
}

const SUBJECT = 'Your seat is reserved: the Fifth Seat'
const PREHEADER = 'You are in. A free place in line for the First 500, and your own link.'
const KICKER = 'The Fifth Seat'
const HEADING = (name: string) => (name ? `You are in, ${name}.` : 'You are in.')
const RESERVED = 'Your seat is reserved.'
const NEXT_TO = (inviter: string) => `You are sitting next to ${inviter}.`
const WHAT_IT_IS = 'A reservation is a place in line for the First 500, and a two-week head start when seats open. It is free, it took no money, and it asks nothing of you.'
const SEE_SEAT = 'See your seat'
const LINK_TITLE = 'Sit next to me'
const LINK_LABEL = 'Your link'
const LINK_NOTE = 'Anyone who reserves through your link sits next to you. It shows who sat next to whom, and it earns nobody anything.'
const LINK_NOT_LIVE = 'Your link starts working on the day reservations open to everyone.'
const NEXT_TITLE = 'What happens next'
const NEXT = 'You will get one more email from us, on the day seats open. Nothing else is sent because you reserved.'
const LET_GO = 'Changed your mind? You can let your seat go at any time on'
const LET_GO_LINK = 'the Fifth Seat page'
const LEGAL = 'The Fifth Seat is a plan for a California cooperative that has not been formed yet. A reservation is not a purchase. Nothing is for sale today.'
const WHY = 'You are getting this note because you reserved a seat on the Fifth Seat page.'

/** A typed display name as one bounded line of plain text: no control characters, no line breaks. It is
 *  escaped where it meets markup, not here, so the plain-text part shows the name as it was typed. The
 *  holder's name sits in the headline, which is set large, so it gets the shorter bound. The cut counts
 *  whole characters: half of an emoji is broken text, and a database can refuse to store it. */
function oneLine(raw: string | null | undefined, max = 80): string {
  const line = (raw ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()
  const chars = Array.from(line)
  return chars.length > max ? `${chars.slice(0, max - 1).join('')}…` : line
}

/** The confirmation a reservation sends, built from plain parts. The sender adds the address. */
export function buildReservationEmail(input: ReservationEmailParts): ReservationEmail {
  const name = oneLine(input.name, 40)
  const inviter = oneLine(input.inviterName)
  // The path rides as it is, the way the other emails that go through sign-in write it: a slash is legal
  // in a query value, and the address stays readable in the plain-text part.
  const pageUrl = `${SITE_URL}/sign-in?next=${FIFTH_SEAT_PATH}`
  const heading = HEADING(name)
  const lead = inviter ? `${RESERVED} ${NEXT_TO(inviter)}` : RESERVED

  const p = (s: string) => `<p data-fq="fq-p" style="${EMAIL_P}color:${EMAIL_INK};">${escapeHtml(s)}</p>`
  const pageLink = `<a href="${escapeHtml(pageUrl)}" style="color:${palette.emailPrimaryStrong};text-decoration:underline;text-underline-offset:3px;">${escapeHtml(LET_GO_LINK)}</a>`
  // The personal link as text in a quiet weight, allowed to break anywhere: it has no spaces to wrap on.
  const linkText = `<span style="font-size:15px;font-weight:400;overflow-wrap:anywhere;word-break:break-all;">${escapeHtml(input.inviteUrl)}</span>`

  const html = emailShell(
    [
      emailKicker(escapeHtml(KICKER)),
      `<h1 data-fq="fq-h1" style="${EMAIL_H1}">${escapeHtml(heading)}</h1>`,
      p(lead),
      p(WHAT_IT_IS),
      emailButton(escapeHtml(SEE_SEAT), escapeHtml(pageUrl)),
      emailSection(escapeHtml(LINK_TITLE), 12),
      emailFacts([{ label: escapeHtml(LINK_LABEL), html: linkText }]),
      p(LINK_NOTE),
      ...(input.inviteLive ? [] : [p(LINK_NOT_LIVE)]),
      emailSection(escapeHtml(NEXT_TITLE), 12),
      p(NEXT),
      `<p data-fq="fq-p" style="${EMAIL_P}color:${EMAIL_INK};">${escapeHtml(LET_GO)} ${pageLink}.</p>`,
      `<hr data-fq="fq-rule" style="border:none;border-top:1px solid ${EMAIL_RULE};margin:28px 0;">`,
      `<p data-fq="fq-muted" style="${EMAIL_P}font-size:13px;line-height:1.6;color:${EMAIL_MUTED};margin:0;">${escapeHtml(LEGAL)}</p>`,
    ].join('\n'),
    { text: escapeHtml(WHY), unsubscribe: false },
    { preheader: PREHEADER, title: SUBJECT },
  )

  const text = [
    KICKER,
    '',
    heading,
    '',
    lead,
    '',
    WHAT_IT_IS,
    '',
    `${SEE_SEAT}: ${pageUrl}`,
    '',
    LINK_TITLE,
    '',
    `${LINK_LABEL}: ${input.inviteUrl}`,
    '',
    LINK_NOTE,
    ...(input.inviteLive ? [] : ['', LINK_NOT_LIVE]),
    '',
    NEXT_TITLE,
    '',
    NEXT,
    '',
    `${LET_GO} ${LET_GO_LINK}: ${pageUrl}`,
    '',
    LEGAL,
    '',
    WHY,
    emailPostalAddress(),
  ].join('\n')

  return { subject: SUBJECT, html, text }
}
