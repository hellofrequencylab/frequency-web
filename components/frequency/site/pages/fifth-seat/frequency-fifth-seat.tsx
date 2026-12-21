// The /fifth-seat BODY on the Frequency design (LIVE-4600): reserve a place in line for a seat, free, in one tap.
//
// One page, three people. A VISITOR (signed out) gets a plain link to join and come straight back. A signed-in
// person WITHOUT a seat gets a form with one button. A HOLDER gets "You're in.", their own link, the people who
// reserved through it, and a quiet way to let the seat go. Everyone gets the same short story underneath: what a
// seat is, who keeps the charter, what a reservation is and is not, what happens next, five questions, and one
// legal line. app/(marketing)/fifth-seat/page.tsx decides who may see the page at all and renders only this.
//
// THE WORDS ARE ONE BLOCK (`WORDS`, below) so they can be read and approved in one place. Rules they keep: they
// state a plan as a plan, they name no cost, date or amount, they promise nothing beyond a place in line, and a
// person with a seat is a seatholder. scripts/probes/live-4600-fifth-seat-page.mjs reads this folder for the
// words the page may never use.
//
// NO CLIENT STATE. The two buttons are plain forms posting to server actions, which send the person back here,
// so the page works with JavaScript off and what it shows is always what the record says. The only client code
// is the button's pending look and the page-view count (two small files beside this one), and the site shell's
// own header override.
//
// FOUR BLOCKS BELONG TO OTHER FILES in this folder (who invited you, the personal link, the count, who sat next
// to you). This file places them and app/themes/frequency/site-funnel.css (the fst- block) styles them. They are
// rendered from here, a Server Component, and are never imported into a client file.
//
// Layout: the kit's photo hero with the promise on the left and the action on the right (one column on a phone,
// the button first in its card so it sits above the fold), then the kit's section head, cards and questions.

import Link from 'next/link'
import type { CSSProperties } from 'react'
import '@/app/themes/active/site-pages-b'
import '@/app/themes/active/site-funnel'
import { releaseSeatAction, reserveSeatAction } from '@/app/(marketing)/fifth-seat/actions'
import { SitePage } from '@/components/frequency/site/shell/site-page'
import type { FifthSeatPageOpen } from '@/lib/fifth-seat/reserve-flow'
import { formatDateLong } from '@/lib/format-date'
import { HOME_TZ } from '@/lib/time/home-zone'
import { FnHead } from '../funnel/parts'
import { photoBg } from '../shared/photo-bg'
import { InviteCard } from './invite-card'
import { InvitedBy } from './invited-by'
import { SatNextToYou } from './sat-next-to-you'
import { SeatCounter } from './seat-counter'
import type { SeatNotice } from './seat-page-notice'
import { SeatPageViewed } from './seat-page-viewed'
import { SeatPendingButton } from './seat-pending-button'

/** A closing circle at dusk, from the brand photo set: people sitting together, which is the whole idea. */
const HERO_STILL = '/brand/frequency/photos/boc-circle-dusk.jpg'
const HERO_AURA = { '--fq-aura-opacity': 0.22 } as CSSProperties
/** Where a signed-in person edits their own profile (app/(main)/settings/profile). */
const PROFILE_EDIT_PATH = '/settings/profile'

/** Every word this file puts on the page, in the order a person meets it. */
const WORDS = {
  label: 'The Fifth Seat',
  hero: {
    title: 'A real seat at the table.',
    lede: "Frequency is building a way for the people who gather here to hold a real seat at its table. Reserving yours is free, and it holds your place in line.",
  },
  holderHero: {
    title: "You're in.",
    lede: (date: string) => `Your seat is reserved. You've held your place in line since ${date}.`,
  },
  /** Signed out. */
  visitor: {
    button: 'Reserve my seat',
    body: "It's free, with no money and no card. A reservation holds your place in line, and you can let it go any time.",
    note: "You reserve with a free Frequency account, so every reservation is a real person. Join, confirm your email, and you'll land back here to tap once.",
  },
  /** Signed in, no seat yet. */
  guest: {
    button: 'Reserve my seat',
    body: "It's free, with no money and no card. A reservation holds your place in line, and you can let it go any time.",
    note: 'One tap. A reservation sends one email now and one on the day seats open. Nothing else.',
  },
  /** Signed in, and they let a seat go earlier. */
  back: {
    title: 'You let your seat go',
    body: 'You can have it back any time. Reserving again puts you back in line, starting today.',
    button: 'Reserve my seat again',
    note: 'Still free, with no money and no card.',
  },
  /** A holder's own card. */
  kept: {
    title: 'Your reservation',
    body: "It holds your place in line and gives you a two-week head start when seats open. We'll email you once more, on the day seats open. Nothing else.",
    profile: 'The people you invite see your name and photo.',
    profileLink: 'Add your town and a photo',
  },
  release: {
    open: 'Let my seat go',
    confirm: 'Letting go gives up your place in line. You can reserve again later, from the back of the line.',
    /** Only while reservations are closed to most people: holding a seat can be the one thing keeping this page open. */
    whileClosed: "Reservations aren't open to everyone yet, so you may not be able to open this page again until they are.",
    button: 'Yes, let my seat go',
  },
  closed: "Reservations aren't open to everyone yet. For now, only you and a few others can see this page.",
  notices: {
    retry: "We couldn't save your seat just then, so please try again.",
    slow: 'That was a lot of taps in a short time. Give it a minute, then try again.',
    kept: "We couldn't let your seat go just then, so it's still yours. Try again if you'd like.",
  },
  plan: {
    label: 'The plan',
    title: "What you're reserving.",
    note: "Seats aren't open yet. Here's the plan, stated as a plan.",
    beats: [
      {
        title: 'What a seat is',
        lines: [
          "A seat means you belong here and you have a voice. One person, one seat, one vote: nobody can hold more than one, and nobody's vote counts for more than yours.",
          "Frequency's board has five seats. Seatholders, together, choose who sits in one of them. That's the fifth seat. And every season, the books are opened to seatholders.",
        ],
      },
      {
        title: 'Who keeps the charter',
        lines: ['A Council of women holds the charter and keeps the mission. Women lead first here.'],
      },
      {
        title: "What a reservation is, and isn't",
        lines: [
          'It holds your place in line. The first seats go to the First 500, and a reservation gives you a two-week head start when seats open.',
          "It's free. It takes no money and no card. It promises nothing from you, and nothing to you beyond your place in line. You can let it go any time.",
        ],
      },
      {
        title: 'What happens next',
        lines: [
          'A reservation sends one email now and one on the day seats open. Nothing else.',
          'The full terms will be published before any seat is offered.',
        ],
      },
    ],
  },
  questions: {
    label: 'Straight answers',
    title: 'Questions before you reserve.',
    list: [
      { q: 'Does it cost anything?', a: 'No. Reserving is free. It takes no money and no card.' },
      {
        q: 'What am I agreeing to?',
        a: "Only to hold a place in line. A reservation promises nothing from you, and nothing to you beyond that place. It isn't a purchase, and nothing is for sale today.",
      },
      {
        q: 'What will you email me?',
        a: 'A reservation sends two emails: one now to confirm it, and one on the day seats open. Nothing else comes from it.',
      },
      {
        q: 'Can I change my mind?',
        a: 'Yes. You can let your seat go any time, right from this page. If you reserve again later, you rejoin the line from that day.',
      },
      {
        q: 'Who can reserve?',
        a: "Anyone with a free Frequency account. It's one seat per person, and the account is how we know every reservation is a real person.",
      },
    ],
  },
  legal:
    'The Fifth Seat is a plan for a California cooperative that has not been formed yet. A reservation is not a purchase, and nothing is for sale today. The full terms will be published before any seat is offered.',
} as const

/** The one line a notice becomes, or null when it no longer fits what the page shows. A seat that did get
 *  saved on a second try must not sit under "we couldn't save your seat". */
function noticeLine(notice: SeatNotice | null, viewer: FifthSeatPageOpen['viewer']): string | null {
  if (notice === 'slow') return WORDS.notices.slow
  if (notice === 'retry' && viewer !== 'holder') return WORDS.notices.retry
  if (notice === 'kept' && viewer === 'holder') return WORDS.notices.kept
  return null
}

/** The hidden field both forms carry: the code of the link the page was opened on, when there was one. */
function CodeField({ code }: { code: string | null }) {
  return code ? <input type="hidden" name="by" value={code} /> : null
}

/** The one action for someone without a seat. The button comes first so it is above the fold on a phone. */
function ReserveCard({ data }: { data: FifthSeatPageOpen }) {
  if (data.viewer === 'visitor') {
    return (
      <div className="fst-card">
        <Link className="btn fq-iri-btn fst-go" href={data.joinHref}>
          {WORDS.visitor.button}
        </Link>
        <p>{WORDS.visitor.body}</p>
        <p className="fst-card-note">{WORDS.visitor.note}</p>
      </div>
    )
  }
  // Someone who let a seat go reads what coming back means before the button that does it.
  if (data.seat?.status === 'released') {
    return (
      <div className="fst-card">
        <h2 className="fst-card-title">{WORDS.back.title}</h2>
        <p>{WORDS.back.body}</p>
        <form action={reserveSeatAction}>
          <CodeField code={data.inviteCode} />
          <SeatPendingButton className="btn fq-iri-btn fst-go">{WORDS.back.button}</SeatPendingButton>
        </form>
        <p className="fst-card-note">{WORDS.back.note}</p>
      </div>
    )
  }
  return (
    <div className="fst-card">
      <form action={reserveSeatAction}>
        <CodeField code={data.inviteCode} />
        <SeatPendingButton className="btn fq-iri-btn fst-go">{WORDS.guest.button}</SeatPendingButton>
      </form>
      <p>{WORDS.guest.body}</p>
      <p className="fst-card-note">{WORDS.guest.note}</p>
    </div>
  )
}

/** A holder's own card: what the reservation holds, one quiet link to their profile, and the way out. */
function KeptCard({ data }: { data: FifthSeatPageOpen }) {
  return (
    <div className="fst-card">
      <h2 className="fst-card-title">{WORDS.kept.title}</h2>
      <p>{WORDS.kept.body}</p>
      <p className="fst-card-note">
        {WORDS.kept.profile} <Link href={PROFILE_EDIT_PATH}>{WORDS.kept.profileLink}</Link>
      </p>
      {/* Letting go is two deliberate taps, and it works with JavaScript off: the first opens this, the second
          is the button inside. Only a reserved seat can be let go, so the control shows for that status alone. */}
      {data.seat?.status === 'reserved' && (
        <details className="fst-release">
          <summary className="btn txt">{WORDS.release.open}</summary>
          <div className="fst-release-body">
            <p className="fst-card-note">{WORDS.release.confirm}</p>
            {!data.reservationsOpen && <p className="fst-card-note">{WORDS.release.whileClosed}</p>}
            <form action={releaseSeatAction}>
              <CodeField code={data.inviteCode} />
              <SeatPendingButton className="btn btn-ghost fst-go">{WORDS.release.button}</SeatPendingButton>
            </form>
          </div>
        </details>
      )}
    </div>
  )
}

export function FrequencyFifthSeat({ data, notice }: { data: FifthSeatPageOpen; notice: SeatNotice | null }) {
  const holder = data.viewer === 'holder'
  const alert = noticeLine(notice, data.viewer)
  const hero =
    holder && data.seat
      ? { title: WORDS.holderHero.title, lede: WORDS.holderHero.lede(formatDateLong(data.seat.reservedAt, HOME_TZ)) }
      : WORDS.hero

  return (
    <>
      {/* The header's own button leads to the plain join flow, which would not bring anyone back here. */}
      <SitePage cta="none" />
      <SeatPageViewed />

      <section className="fn-hero fn-photo fsb-hero" data-screen-label="01 Reserve">
        <div className="fn-bg" style={photoBg(HERO_STILL)} aria-hidden="true" />
        <div className="fn-shade" aria-hidden="true" />
        <div className="fq-aura" style={HERO_AURA} aria-hidden="true" />
        <div className="fq-grain" aria-hidden="true" />
        <div className="wrap fsb-grid">
          <div className="fst-copy">
            {data.inviter && <InvitedBy inviter={data.inviter} />}
            <div className="label">
              <b>{WORDS.label}</b>
            </div>
            <h1 className="h-xl">{hero.title}</h1>
            <p className="fn-lede">{hero.lede}</p>
          </div>
          {/* A column of cards. The count renders nothing until there is one to show, and a column leaves
              no gap where it would have been. */}
          <div className="fsb-form">
            {alert && (
              <p className="fst-card fst-alert" role="alert">
                {alert}
              </p>
            )}
            {holder ? data.invite && <InviteCard url={data.invite.url} live={data.invite.live} /> : <ReserveCard data={data} />}
            <SeatCounter count={data.count} />
            {!data.reservationsOpen && <p className="fst-card fst-card-note">{WORDS.closed}</p>}
          </div>
        </div>
      </section>

      {holder && (
        <section className="fn-sec" data-screen-label="02 Your seat">
          <div className="wrap fg">
            {data.satNextTo && <SatNextToYou people={data.satNextTo.people} unnamed={data.satNextTo.unnamed} />}
            <KeptCard data={data} />
          </div>
        </section>
      )}

      <section className="fn-sec" data-screen-label="03 The plan">
        <div className="wrap">
          <FnHead label={WORDS.plan.label} title={WORDS.plan.title} note={WORDS.plan.note} />
          <div className="g3">
            {WORDS.plan.beats.map((beat) => (
              <div className="pc" key={beat.title}>
                <h3>{beat.title}</h3>
                {beat.lines.map((line) => (
                  <p key={line}>{line}</p>
                ))}
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="fn-sec" data-screen-label="04 Questions">
        <div className="wrap">
          <FnHead label={WORDS.questions.label} title={WORDS.questions.title} />
          <div className="qa">
            {WORDS.questions.list.map((item) => (
              <details key={item.q}>
                <summary>{item.q}</summary>
                <p>{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="fn-sec" data-screen-label="05 Small print">
        <div className="wrap">
          <p className="fst-legal">{WORDS.legal}</p>
        </div>
      </section>
    </>
  )
}
