'use client'

import { useEffect, useMemo, useRef, useState, useTransition } from 'react'
import Link from 'next/link'
import { FqIcon } from '@/components/frequency/icon'
import { answerEvent } from '@/app/(main)/events/answer-actions'
import { notSeatedLine, saidYes, YES_LABEL, type EventAnswer } from '@/lib/events/event-answer'
import { fqToast } from '../shared/toast'
import { FqAvatar, phStyle } from '../shared/avatar'
import { SystemNotice } from '../shared/system-notice'
import { eventCoverFallback } from '@/lib/feature-builder/covers'
import { distanceLabel, firstSlotWith, friendsLine, type HomeSlot, type RankedHomeEvent } from '@/lib/feed/home-rank'
import type { HomePlan } from '@/lib/feed/frequency-home'

// UP NEXT, NEAR YOU and YOUR PEOPLE'S PLANS: one island because one piece of state drives all three
// (the design's `going` map). Every Going / Maybe / Can't go is the real RSVP action
// (answerEvent, which says whether it became a seat, a waitlist place or a request), and a refusal rolls the button back and says so: a paid or closed event answers
// on its own page, so the toast points there instead of lighting a Going nobody holds.

const SLOTS: [HomeSlot, string][] = [
  ['now', 'Now'],
  // Everything later today, whatever the hour: a 9am class is not "Tonight" (LIVE-FEED-DAYTIME). Each card says its part of the day.
  ['tonight', 'Later today'],
  ['tomorrow', 'Tomorrow'],
  ['week', 'This week'],
]
// Near you shows the first three that fit; the rest are one tap away on /events (feed rethink 2026-12-09:
// three picks, not thirteen filter controls).
const NEAR_SHOWN = 3

/** The Caught up card's "Find something for tonight" reaches in here through this event. */
export const NEAR_EVENT = 'fq:near-tonight'

type Status = EventAnswer | null

export function FeedPlanner({
  events,
  plans,
  doorZaps,
  hasHome,
  showWhy = true,
  firstWeek = false,
  guest = false,
}: {
  events: RankedHomeEvent[]
  plans: HomePlan[]
  doorZaps: number
  hasHome: boolean
  /** Settings, Feed: "Show why I see things" (lib/feed/why-pref.ts). */
  showWhy?: boolean
  /** The member has never said Going (LIVE-3270): the hero asks for one first pick this week. */
  firstWeek?: boolean
  /** The signed-out Feed (LIVE-3511): Going opens the event's own seat form (email only, no account) instead of the
   *  join overlay, which used to swallow the tap and lose the event. Guests make most RSVPs today. */
  guest?: boolean
}) {
  const [status, setStatus] = useState<Record<string, Status>>(() => Object.fromEntries(events.map((e) => [e.id, e.myStatus])))
  const [pick, setPick] = useState(0)
  const [heroDone, setHeroDone] = useState(false)
  const [radius, setRadius] = useState<number>(5)
  // Open on the first tab that has something within the radius: "Now" is only what is live or starts
  // within two hours, so it is often empty while the week is full (LIVE-1161).
  const [slot, setSlot] = useState<HomeSlot>(
    () =>
      firstSlotWith((s) =>
        events.some((e) => e.slot === s && (e.distanceMi == null ? !!e.myCircleName || !hasHome : e.distanceMi <= 5) && e.myStatus !== 'not_going'),
      ) ?? 'now',
  )
  const [, startTransition] = useTransition()
  const nearRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const on = () => {
      setSlot('tonight')
      const el = nearRef.current
      const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 110, behavior: still ? 'auto' : 'smooth' })
    }
    window.addEventListener(NEAR_EVENT, on)
    return () => window.removeEventListener(NEAR_EVENT, on)
  }, [])

  const byId = useMemo(() => new Map(events.map((e) => [e.id, e])), [events])

  // The hero carousel: the top three ranked picks the member has not answered yet. Fixed at mount
  // so answering one advances to the next instead of reshuffling under the finger.
  // Only events that take an RSVP: an unclaimed listing has no Going (LIVE-3252, LIVE-3270). A first-week
  // member gets up to five picks, so a first "Can't go" still leaves something to say yes to.
  const [picks] = useState(() =>
    events
      .filter((e) => e.takesRsvp !== false && (e.myStatus == null || e.myStatus === 'maybe'))
      .slice(0, firstWeek ? 5 : 3)
      .map((e) => e.id),
  )
  const kicker = firstWeek ? 'Pick one thing this week' : 'Up next for you'

  function rsvp(id: string, next: 'going' | 'maybe' | 'not_going', message: string | null) {
    const e = byId.get(id)
    if (!e) return
    const prev = status[id] ?? null
    setStatus((s) => ({ ...s, [id]: next }))
    startTransition(async () => {
      const res = await answerEvent(id, next, e.slug)
      if ('error' in res) {
        setStatus((s) => ({ ...s, [id]: prev }))
        fqToast(next === 'going' ? `${e.title} takes its RSVP on the event page.` : 'That did not save. Try again.')
        if (next === 'going') setHeroDone(false)
        return
      }
      setStatus((s) => ({ ...s, [id]: res.data }))
      const said = notSeatedLine(res.data) ?? message
      if (said) fqToast(said)
    })
  }

  const toggle = (id: string) => {
    const e = byId.get(id)
    if (!e) return
    if (saidYes(status[id])) rsvp(id, 'not_going', `Removed ${e.title} from your week.`)
    else rsvp(id, 'going', `You’re going to ${e.title}.`)
  }

  const heroId = picks.length > 0 ? picks[pick % picks.length] : null
  const hero = heroId ? byId.get(heroId) ?? null : null
  const nextPick = () => {
    setPick((p) => p + 1)
    setHeroDone(false)
  }

  const fits = (e: RankedHomeEvent) => e.distanceMi == null ? !!e.myCircleName || !hasHome : e.distanceMi <= radius
  const near = events.filter((e) => e.slot === slot && fits(e) && status[e.id] !== 'not_going')
  const nextSlot = near.length === 0 ? firstSlotWith((s) => events.some((e) => e.slot === s && fits(e) && status[e.id] !== 'not_going'), slot) : null
  const withFriends = near.filter((e) => e.friends.length > 0).length
  // The live count; an empty result says so in the body ("Nothing that fits within N mi."), not twice.
  const resultLine = `${near.length} ${near.length === 1 ? 'thing' : 'things'}${withFriends ? ` · ${withFriends} with friends` : ''}`

  return (
    <>
      {hero ? (
        <section className="fa-hero" aria-label={kicker}>
          {/* SCAN-911: an event with no art gets no photo pane (it painted an empty sand block); the
              badge then rides beside the kicker. */}
          {hero.coverUrl ? (
            <Link href={`/events/${hero.slug}`} className="fa-hero-ph ph" style={phStyle(hero.coverUrl)} aria-label={hero.badge ? `${hero.title} · ${hero.badge}` : hero.title}>
              {hero.badge && <span className="fa-badge">{hero.badge}</span>}
            </Link>
          ) : null}
          <div className="fa-hero-body">
            <div className="fa-between">
              <span className="k">
                {kicker}
                {!hero.coverUrl && hero.badge && <span className="fa-badge is-inline">{hero.badge}</span>}
              </span>
              {picks.length > 1 && <span className="fa-f13">{`${(pick % picks.length) + 1} of ${picks.length}`}</span>}
            </div>
            {firstWeek && (
              <span className="fa-m13">Say you are coming to one thing near you. We will remind you the day before.</span>
            )}
            <Link href={`/events/${hero.slug}`} className="fa-hero-title">{hero.title}</Link>
            <span className="fa-hero-where">{whereLine(hero)}</span>
            <span className="fa-who">
              {hero.friends.length > 0 && (
                <span className="faces">
                  {hero.friends.slice(0, 3).map((f) => <FqAvatar key={f.id} url={f.avatarUrl} name={f.name} />)}
                </span>
              )}
              <span className="fa-m13">
                {friendsLine(hero.friends, hero.goingCount, hero.live, hero.hostName)}
                {doorZaps > 0 ? ` · ⚡ ${doorZaps} at the door` : ''}
              </span>
            </span>
            {/* The where line already carries the distance; a why that only restates it is dropped. */}
            {showWhy && !(distanceLabel(hero.distanceMi) && /^(Close to home\.|[\d.]+ mi from home\.)$/.test(hero.why)) && <span className="why">{hero.why}</span>}
            {guest ? (
              <div className="fa-actions">
                {/* A plain link: the join overlay lets an event page through (lib/feed/join-gate.ts), so the tap lands
                    on the seat form, where a guest RSVPs with an email and no account. */}
                <a className="btn pa lg" href={`/events/${hero.slug}#rsvp`}>
                  Going
                </a>
                <a className="btn lg" href={`/events/${hero.slug}`}>
                  See details
                </a>
              </div>
            ) : !heroDone ? (
              <div className="fa-actions">
                <button
                  type="button"
                  className="btn pa lg"
                  onClick={() => {
                    setHeroDone(true)
                    rsvp(hero.id, 'going', null)
                  }}
                >
                  Going
                </button>
                <button
                  type="button"
                  className="btn lg"
                  onClick={() => {
                    rsvp(hero.id, 'maybe', `Marked maybe for ${hero.title}. Next idea.`)
                    nextPick()
                  }}
                >
                  Maybe
                </button>
                <button
                  type="button"
                  className="btn txt lg"
                  onClick={() => {
                    rsvp(hero.id, 'not_going', null)
                    nextPick()
                  }}
                >
                  Can’t go
                </button>
              </div>
            ) : (
              <div className="stack" style={{ gap: 12, marginTop: 4 }}>
                <span className="fa-done">
                  <FqIcon name="checkin" />
                  {notSeatedLine(status[hero.id] ?? 'going') ?? 'You’re going. It’s on your week.'}
                </span>
                <div className="row wrap" style={{ gap: 8 }}>
                  <Link href={`/events/${hero.slug}`} className="btn sm">
                    See the event
                  </Link>
                  {picks.length > 1 && (
                    <button type="button" className="btn txt sm" onClick={nextPick}>
                      Next idea →
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </section>
      ) : (
        <section className="fa-hero fa-hero-empty" aria-label="Up next for you">
          <div className="fa-hero-body">
            <span className="k">Up next for you</span>
            <SystemNotice
              icon="event"
              title="Nothing ranked for you this week yet."
              body="Tell us what you are into by joining a Circle, or put something on the calendar yourself."
              actions={[
                { href: '/events', label: 'Browse events', primary: true },
                { href: '/events/new', label: 'Add an event' },
              ]}
            />
          </div>
        </section>
      )}

      <div ref={nearRef} className="fa-sh near">
        <span className="fa-h18">
          <span className="fa-livedot fq-breathe" aria-hidden />
          Near you
        </span>
        {near.length > 0 && <span className="fa-f13">{resultLine}</span>}
      </div>
      <div className="fa-filters">
        <div className="tabs" role="group" aria-label="When">
          {SLOTS.map(([k, label]) => (
            <button key={k} type="button" className={slot === k ? 'on' : undefined} aria-pressed={slot === k} onClick={() => setSlot(k)}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="list fa-near">
        {near.slice(0, NEAR_SHOWN).map((e) => {
          const said = status[e.id]
          return (
            <div key={e.id}>
              <Link href={`/events/${e.slug}`} className="fa-thumb ph" style={phStyle(e.coverUrl ?? eventCoverFallback(e.title))} aria-label={e.title} />
              <span className="fa-rowtxt">
                <span className="t1">
                  {e.live && <span className="dot fq-breathe" aria-hidden />}
                  <Link href={`/events/${e.slug}`}>{e.title}</Link>
                </span>
                <span className="t2">{whereLine(e)}</span>
                <span className="row" style={{ gap: 8 }}>
                  {e.friends.length > 0 && (
                    <span className="faces">
                      {e.friends.slice(0, 3).map((f) => <FqAvatar key={f.id} url={f.avatarUrl} name={f.name} />)}
                    </span>
                  )}
                  <span className="fa-whytag">{friendsLine(e.friends, e.goingCount, e.live, e.hostName)}</span>
                </span>
              </span>
              {e.takesRsvp === false ? (
                <Link href={`/events/${e.slug}`} className="btn">
                  See it
                </Link>
              ) : guest ? (
                <a className="btn" href={`/events/${e.slug}#rsvp`}>
                  Go
                </a>
              ) : (
                <button type="button" className={saidYes(said) ? 'btn pa' : 'btn'} aria-pressed={saidYes(said)} onClick={() => toggle(e.id)}>
                  {saidYes(said) && <FqIcon name={said === 'going' ? 'checkin' : 'clock'} />}
                  {saidYes(said) ? YES_LABEL[said] : 'Go'}
                </button>
              )}
            </div>
          )
        })}
      </div>
      {near.length > 0 && (
        // A visitor's rest of the week is the public calendar (LIVE-3515), the same page the home button opens.
        <Link href={guest ? '/discover/events' : '/events'} className="fa-link fa-near-all">
          {near.length > NEAR_SHOWN ? `See all ${near.length}, and the rest of the week` : 'See the rest of the week'}
        </Link>
      )}
      {near.length === 0 && (
        <SystemNotice
          icon="pin"
          title={nextSlot ? `Nothing ${slot === 'now' ? 'right now' : SLOTS.find(([k]) => k === slot)![1].toLowerCase()} within ${radius} mi.` : hasHome ? `Nothing that fits within ${radius} mi.` : 'Nothing on for that yet.'}
          body={nextSlot ? `There is more on ${SLOTS.find(([k]) => k === nextSlot)![1].toLowerCase()}.` : hasHome ? 'Widen the circle, try another day, or put something on yourself.' : 'Set a home base and we will show what is close.'}
          actions={[
            hasHome ? { href: '/events/new', label: 'Add an event' } : { href: '/settings/profile', label: 'Set your home base', primary: true },
            { href: '/events', label: 'Browse events' },
          ]}
          className="fa-notice-flush"
        />
      )}
      {nextSlot && (
        <button type="button" className="btn sm fa-widen" onClick={() => setSlot(nextSlot)}>
          Show {SLOTS.find(([k]) => k === nextSlot)![1].toLowerCase()}
        </button>
      )}
      {near.length === 0 && !nextSlot && hasHome && radius < 15 && (
        <button type="button" className="btn sm fa-widen" onClick={() => setRadius(15)}>
          Widen to 15 mi
        </button>
      )}

      {/* Your people's plans shows only when someone has one (feed rethink 2026-12-09: no empty boxes). */}
      {plans.length > 0 && (
      <>
          <div className="fa-sh">
            <span className="fa-h18">Your people’s plans</span>
            <span className="fa-f13">This week</span>
          </div>
          <div className="fa-plans">
            {plans.map((p) => {
              const said = status[p.eventId]
              return (
                <div key={`${p.who}-${p.eventId}`} className="fa-plan">
                  <FqAvatar url={p.avatarUrl} name={p.who} />
                  <span className="stack" style={{ gap: 5 }}>
                    <span className="t1">{p.who}</span>
                    <Link href={`/events/${p.eventSlug}`} className="t2">
                      {p.what}
                    </Link>
                  </span>
                  <span className="grow" />
                  {saidYes(said) ? (
                    <span className="fa-in">{said === 'going' ? 'You’re in' : YES_LABEL[said]}</span>
                  ) : (
                    <button type="button" className="btn sm" onClick={() => toggle(p.eventId)}>
                      Join
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        </>
      )}
    </>
  )
}

function whereLine(e: RankedHomeEvent): string {
  // A non-breaking space keeps "4.7 mi" on one line when the where line wraps.
  const dist = distanceLabel(e.distanceMi)?.replace(' ', '\u00a0')
  return [e.when, e.location, dist ?? (e.myCircleName ? e.myCircleName : null)].filter(Boolean).join(' · ')
}
