import Image from 'next/image'
import type { ReactNode } from 'react'
import '@/app/themes/active/members-b'
import { eventCoverFocusStyle } from '@/lib/events/cover-focus'
import { FqIcon, type FqIconName } from '@/components/frequency/icon'

// THE EVENT HEADER, FREQUENCY PIECES (SCAN-903). The member event page keeps the original
// EventDetailTemplate layout under Frequency (FQ_EVENT_KIT_LAYOUT is off by owner ruling, 2026-10-14),
// so these are not a second layout: they are the nodes the page hands that template's slots when the
// design is Frequency. The cover, the facts as text lines (SCAN-955), and the action row. DAWN never
// renders this file.
//
// Owner, 2026-10-14: "I feel like we can do better on the event listing header and title area." The
// flyer was cropped through its own lettering, the title was oversized with the buttons floating
// beside it, and the facts were loose lines. Each piece below answers one of those.

/**
 * THE COVER, CROPPED TO THE FRAME. Owner, 2026-10-30: the header "should be cropped with the focus
 * chooser". A portrait flyer used to sit `contain`ed in a wide frame with a blurred backdrop beside
 * it (the 2026-10 contain ruling), which read as a small poster in a lavender box. The art now fills
 * the frame with `object-fit: cover`, and the host's focal point (events.theme.coverFocus, picked in
 * the header controls) decides which part of the photo survives the crop. Unset focus is centered.
 */
export function FqEventCover({
  src,
  alt,
  focus,
  unoptimized,
  dateDay,
  dateMonth,
  height = 'standard',
}: {
  src: string | null
  alt: string
  focus: string | null
  unoptimized: boolean
  /** The host's Hero height (events.theme.heroHeight, LIVE-2363): short / standard / tall. */
  height?: 'short' | 'standard' | 'tall'
  /** The no-cover placeholder leads with the date, like the DAWN one. */
  dateDay: string
  dateMonth: string
}) {
  if (!src) {
    return (
      <div className="fqm-evh-cover is-empty">
        <span className="fqm-evh-cover-date">
          <b>{dateDay}</b>
          <i>{dateMonth}</i>
        </span>
      </div>
    )
  }
  return (
    <div className="fqm-evh-cover" data-height={height === 'standard' ? undefined : height}>
      <Image
        src={src}
        alt={alt}
        fill
        sizes="(max-width: 1024px) 100vw, 1344px"
        className="fqm-evh-cover-art"
        style={eventCoverFocusStyle(focus)}
        preload
        unoptimized={unoptimized}
      />
    </div>
  )
}

/** One line of the facts block (SCAN-955). Owner, 2026-10-15: "The events look like trash with all
 *  the icons under the hero. Clean that all up. It used to look good in the dawn system." So the
 *  facts are text again, read the way the DAWN header reads them: no tile, no column of glyphs. The
 *  date and the place carry the same two small inline marks DAWN gives them (a calendar and a pin),
 *  sized to the text and drawn in its colour; every other line passes no icon and is pure text. */
export function FqEventFact({
  icon,
  children,
  className,
}: {
  icon?: FqIconName
  children: ReactNode
  className?: string
}) {
  return (
    <div className={className ? `fqm-evh-fact ${className}` : 'fqm-evh-fact'}>
      {icon && <FqIcon name={icon} className="fqm-evh-fact-mk" />}
      {/* A div, not a span: the host line arrives as a <p> (the DAWN line's own markup). */}
      <div className="fqm-evh-fact-b">{children}</div>
    </div>
  )
}

/** The series facts folded into one quiet line (SCAN-955): the cadence, its end and the next date
 *  read as one sentence, and when the series has other dates the line itself is the summary of a
 *  small "More dates" disclosure that opens onto them. Nothing about the series stacks any more. */
export function FqEventSeries({ line, dates }: { line: ReactNode; dates: ReactNode }) {
  if (!dates) return <FqEventFact className="is-series">{line}</FqEventFact>
  return (
    <details className="fqm-evh-fact is-series fqm-evh-more">
      <summary className="fqm-evh-fact-b">
        <span>{line}</span>
        <span className="fqm-evh-more-t">More dates</span>
      </summary>
      {dates}
    </details>
  )
}

/** What the header's primary action says for this viewer. The control itself is the Join box in the
 *  body (RSVP, tickets, waitlist, guest forms): this is the one-tap way to it, so it never decides
 *  anything the box does not. Null when there is nothing to do (cancelled, ended, sold out). */
export function fqEventPrimaryAction(input: {
  cancelled: boolean
  ended: boolean
  ticketsMode: boolean
  ownsTicket: boolean
  soldOut: boolean
  going: boolean
  /** Asked to join, and the host has not answered yet. */
  requested: boolean
  /** The host approves each person, so the first step is a request even when the event is full. */
  needsApproval: boolean
  waitlisted: boolean
  full: boolean
  /** LIVE-3252: an unclaimed listing (or a private claim draft) takes no RSVP and no ticket, so the header
   *  offers no join action at all. Its join box only points at the organizer's own page. */
  listed?: boolean
}): { label: string; icon: FqIconName; done: boolean } | null {
  if (input.cancelled || input.ended || input.listed) return null
  if (input.ticketsMode) {
    if (input.ownsTicket) return { label: 'Your ticket', icon: 'ticket', done: true }
    if (input.soldOut) return null
    return { label: 'Get tickets', icon: 'ticket', done: false }
  }
  if (input.going || input.ownsTicket) return { label: "You're going", icon: 'check', done: true }
  if (input.requested) return { label: 'Request sent', icon: 'clock', done: true }
  if (input.waitlisted) return { label: 'On the waitlist', icon: 'clock', done: true }
  if (input.needsApproval) return { label: 'Request to join', icon: 'event', done: false }
  if (input.full) return { label: 'Join waitlist', icon: 'clock', done: false }
  return { label: 'RSVP', icon: 'event', done: false }
}

/** The id the Join box carries under Frequency, so the header's primary action can jump to it. */
export const FQ_EVENT_JOIN_ID = 'event-join'

/** THE ONE ACTION ROW: the RSVP / ticket action first, then Share, then the manager's tools. */
export function FqEventActionRow({
  primary,
  share,
  manage,
}: {
  primary: ReturnType<typeof fqEventPrimaryAction>
  share: ReactNode
  /** Manage and Edit, already rendered as quiet kit buttons. Null for a guest. */
  manage: ReactNode
}) {
  return (
    <div className="fqm-evh-act">
      {primary && (
        <a className={primary.done ? 'btn fqm-evh-done' : 'btn pa'} href={`#${FQ_EVENT_JOIN_ID}`}>
          <FqIcon name={primary.icon} />
          {primary.label}
        </a>
      )}
      {share}
      {manage && <span className="fqm-evh-tools">{manage}</span>}
    </div>
  )
}
