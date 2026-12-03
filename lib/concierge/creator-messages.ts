// The words the Creator Concierge sends (LIVE-2670). PURE and FIXED: every sentence a creator reads
// is written here, by people, in the house voice (plain, warm, no em dashes). The model never writes
// a word of it. It only picks which of these messages fits a reply and which offered time they chose
// (./creator-reply.ts), the same reply-authorship boundary as lib/comms/vera-conversation.ts.
//
// Owner rulings 2026-12-01 (claim thread): the emails come from Frequency and are signed "The
// Frequency team"; a footer line says Frequency's assistant helps write the replies (California
// Bus. & Prof. Code 17941, a bot used to encourage a sale must not hide that it is one).
// Owner ruling 2026-12-02 (LIVE-2841): the call is a free 15-minute walkthrough with the Frequency
// team, not a call with one person.

import { HOME_TZ } from '@/lib/time/home-zone'

export const CONCIERGE_SIGNATURE = 'The Frequency team'
export const CONCIERGE_DISCLOSURE =
  "Frequency's assistant helps write these notes and books the calls. Reply any time and a person on the team will see it."

interface Slot {
  /** ISO instant. */
  startsAt: string
}

/** "Wed, Dec 3 at 10:00 AM" in the call's zone. */
export function slotLabel(iso: string, timeZone: string): string {
  const d = new Date(iso)
  const day = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short', month: 'short', day: 'numeric' }).format(d)
  const time = new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit' }).format(d)
  return `${day} at ${time}`
}

function zoneLabel(timeZone: string): string {
  return timeZone === HOME_TZ ? 'Pacific time' : timeZone
}

function timesBlock(slots: Slot[], timeZone: string, bookUrl: string): string {
  if (slots.length === 0) return `Pick any time that suits you here: ${bookUrl}`
  const lines = slots.map((s, i) => `${i + 1}. ${slotLabel(s.startsAt, timeZone)}`)
  return [
    `Here are a few open times (${zoneLabel(timeZone)}):`,
    ...lines,
    '',
    `Reply with the number that works and it is booked. Or pick another time here: ${bookUrl}`,
  ].join('\n')
}

function signOff(body: string[]): string {
  return [...body, '', CONCIERGE_SIGNATURE, '', CONCIERGE_DISCLOSURE].join('\n')
}

export interface ConciergeMessage {
  subject: string
  body: string
}

interface Who {
  firstName: string | null
  eventTitle: string
}

function hi(w: Who): string {
  return w.firstName ? `Hi ${w.firstName},` : 'Hi there,'
}

export function introMessage(w: Who, slots: Slot[], timeZone: string, bookUrl: string): ConciergeMessage {
  return {
    subject: `${w.eventTitle} is yours on Frequency`,
    body: signOff([
      hi(w),
      '',
      `Thanks for claiming ${w.eventTitle}. It is live on Frequency now, where people nearby look for things to do, and you can edit anything on the page.`,
      '',
      'We offer every organizer a free 15-minute walkthrough with the Frequency team: how your gatherings run, what is hard right now, and how to get more of the right people through the door.',
      '',
      timesBlock(slots, timeZone, bookUrl),
    ]),
  }
}

export function followUpMessage(
  kind: 'day2' | 'day5' | 'deadline',
  w: Who,
  slots: Slot[],
  timeZone: string,
  bookUrl: string,
): ConciergeMessage {
  const lead =
    kind === 'day2'
      ? `Just checking in. ${w.eventTitle} is up on Frequency and ready for people to find. A free 15-minute walkthrough is the fastest way to get the rest set up.`
      : kind === 'day5'
        ? 'Last nudge from me on this one. If a free 15-minute walkthrough would help, grab a time below. If now is not right, no reply needed.'
        : 'One more thing before the year ends. We are holding a few walkthroughs this week for organizers who want to start January set up on Frequency.'
  return {
    subject: `Re: ${w.eventTitle} is yours on Frequency`,
    body: signOff([hi(w), '', lead, '', timesBlock(slots, timeZone, bookUrl)]),
  }
}

export function newTimesMessage(w: Who, slots: Slot[], timeZone: string, bookUrl: string): ConciergeMessage {
  return {
    subject: `Re: ${w.eventTitle} is yours on Frequency`,
    body: signOff([hi(w), '', 'No problem. Here are some other times.', '', timesBlock(slots, timeZone, bookUrl)]),
  }
}

export function bookedMessage(w: Who, startsAt: string, timeZone: string): ConciergeMessage {
  return {
    subject: `Re: ${w.eventTitle} is yours on Frequency`,
    body: signOff([
      hi(w),
      '',
      `Your walkthrough is booked for ${slotLabel(startsAt, timeZone)} (${zoneLabel(timeZone)}). A confirmation with the details is on its way.`,
      '',
      'If anything changes, just reply here.',
    ]),
  }
}

export function handoffMessage(w: Who): ConciergeMessage {
  return {
    subject: `Re: ${w.eventTitle} is yours on Frequency`,
    body: signOff([hi(w), '', 'Thanks for the note. Someone from our team will answer this one, usually within a day.']),
  }
}
