'use client'

// THE EVENT PAGE PREVIEW (owner 2026-12-10: "I want the event to look like an event on Frequency", then "Make it look
// like an events' page"). Post Your Event and Start a Series fill in the real public event page as people type: the same
// layout component the share URL renders (FqPublicEventHero, in the member event page's shape: cover, title, facts, RSVP,
// then About and Where beside the Join box), the same members kit sheets, and the real guest RSVP box, made inert. Only
// the browser bar, the drawn site header and the static trail around it are the builder's own. A picked builder cover
// (LIVE-3482) fills the cover as it will live.
//
// The page is drawn at its real width (1180 on a laptop, a phone's width below 860) and scaled to fit the column.
// Styles: feature-studio.css (fb-evp-*); the page's own look comes from members-b.css.
import { useEffect, useRef, useState } from 'react'
import '@/app/themes/active/kit-members'
import '@/app/themes/active/members-b'
import { FqPublicEventHero } from '@/components/frequency/members/event/public-event-hero'
import { GuestRsvpForm } from '@/components/events/guest-rsvp-form'
import { eventDateBadge, slugify } from '@/lib/utils'
import { DEFAULT_EVENT_COVER, eventCoverSrc } from '@/lib/feature-builder/covers'

const DAY_NAMES: Record<string, string> = { MO: 'Monday', TU: 'Tuesday', WE: 'Wednesday', TH: 'Thursday', FR: 'Friday', SA: 'Saturday', SU: 'Sunday' }

/** A 24-hour HH:MM as people say it: 19:30 is 7:30 PM. Empty for an empty time. */
function clock12(time: string): string {
  const m = /^(\d{2}):(\d{2})$/.exec(time)
  if (!m) return ''
  const h = Number(m[1])
  return `${h % 12 || 12}:${m[2]} ${h < 12 ? 'AM' : 'PM'}`
}

/** The stored shape of an event start: the Pacific wall clock as UTC parts (events.starts_at), so the real page's
 *  helpers read it the way they read a posted event. Null when the date does not read. */
function startsAt(date: string | null, time: string): string | null {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null
  const iso = `${date}T${/^\d{2}:\d{2}$/.test(time) ? time : '00:00'}:00Z`
  return Number.isNaN(new Date(iso).getTime()) ? null : iso
}

/** The page's own width at this viewport: the laptop page, or the phone page below the members kit's 860 line. */
const PAGE_WIDE = 1180
/** The public header's main menu, in its order (components/frequency/site/shell/site-header.tsx). */
const SITE_MENU = ['Feed', 'Discover', 'For Spaces', 'Business Spaces', 'Pricing', 'Help']
const PAGE_PHONE = 400

export function EventPagePreview({ title, place, line, time, date, repeatDay, cover }: {
  title: string
  place: string
  line: string
  time: string
  /** The one date (an event), or the next date (a series), as YYYY-MM-DD. */
  date: string | null
  /** A series: the weekday code it repeats on. */
  repeatDay?: string
  /** A builder cover id (lib/feature-builder/covers.ts): the poster and the backdrop wear it, as on the real page. */
  cover?: string
}) {
  const name = title.trim()
  // No pick yet: the first cover stands in, the same one the finish posts with (DEFAULT_EVENT_COVER).
  const coverSrc = eventCoverSrc(cover || DEFAULT_EVENT_COVER)
  const where = place.trim()
  const about = line.trim()
  const iso = startsAt(date, time)
  const chip = iso ? eventDateBadge(iso) : null
  const at = clock12(time)
  const series = repeatDay !== undefined
  const weekly = series ? DAY_NAMES[repeatDay] : undefined
  // The date line and the time line, as the real page writes them: "Thursday, December 17, 2026" and "6:30 PM".
  const dateLine = series
    ? weekly ? `Every ${weekly}` : ''
    : iso ? new Date(iso).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : ''
  const timeLine = at
  const online = /^online$/i.test(where)
  const slug = name ? slugify(name).slice(0, 40) || 'your-event' : series ? 'your-series' : 'your-event'
  const ghost = (text: string) => <span className="fb-evp-ghost">{text}</span>

  // Fit the page to the column: measure the column, draw the page at its real width, scale it down.
  const frameRef = useRef<HTMLDivElement>(null)
  const pageRef = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState<{ width: number; scale: number; height: number }>({ width: PAGE_WIDE, scale: 0.58, height: 0 })
  useEffect(() => {
    const frame = frameRef.current
    const page = pageRef.current
    if (!frame || !page || typeof ResizeObserver === 'undefined') return
    const phone = window.matchMedia('(max-width: 860px)')
    const measure = () => {
      const width = phone.matches ? PAGE_PHONE : PAGE_WIDE
      const scale = Math.min(1, frame.clientWidth / width)
      setFit({ width, scale, height: page.offsetHeight * scale })
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(frame)
    ro.observe(page)
    phone.addEventListener('change', measure)
    return () => { ro.disconnect(); phone.removeEventListener('change', measure) }
  }, [])

  return (
    <div className="fb-window fb-evp-window" aria-hidden="true">
      <div className="fb-window-bar"><i /><i /><i /><span className="fb-window-url">frequencylocal.com/events/{slug}</span></div>
      <div ref={frameRef} className="fb-evp-frame" style={fit.height ? { height: fit.height } : undefined}>
        <div ref={pageRef} className="fb-evp-scale" style={{ width: fit.width, transform: `scale(${fit.scale})` }} inert>
          {/* The site header as a stranger sees it on the share page: the wordmark, the main menu, Log in, Get started.
              Drawn, not mounted: the live header carries ids, menus and listeners one page may only have once. */}
          <div data-surface="stage" className="fb-evp-head">
            <span className="fb-evp-logo" />
            {fit.width === PAGE_PHONE ? (
              <span className="fb-evp-acts fb-evp-acts-phone"><span className="fb-evp-menu">Menu</span></span>
            ) : (
              <>
                <span className="fb-evp-nav">{SITE_MENU.map((m) => <span key={m}>{m}</span>)}</span>
                <span className="fb-evp-acts"><span>Log in</span><span className="btn fq-iri-btn">Get started</span></span>
              </>
            )}
          </div>
          <div data-kit="members" className="fqm-public fb-evp">
            <div className="wrap fqm-pev-wrap">
              <FqPublicEventHero
                breadcrumb={
                  <nav className="fb-evp-trail">
                    <span>Events</span>
                    <span aria-hidden>›</span>
                    <b>{name || (series ? 'Your series' : 'Your event')}</b>
                  </nav>
                }
                cover={{ src: coverSrc, focus: null, alt: '', dateDay: chip ? String(chip.day) : '--', dateMonth: chip?.month ?? 'Date' }}
                modeLabel={online ? 'Online' : 'In person'}
                online={online}
                kicker={series ? 'Gathering · Weekly' : 'Gathering'}
                title={name || ghost(series ? 'Your series name' : 'Your event name')}
                titleAs="p"
                when={{ date: dateLine || ghost(series ? 'Which day' : 'When it happens'), time: timeLine || undefined }}
                where={{ name: where || ghost('Where it happens') }}
                host="you"
                going={null}
                rsvpHref="#"
                main={
                  <>
                    <section className="panel stack">
                      <span className="h2">About</span>
                      <p className="body fqm-pre">{about || ghost('One line about what to expect.')}</p>
                    </section>
                    {!online && (
                      <section className="panel stack">
                        <span className="h2">Where</span>
                        <span className="body">{where || ghost('Where it happens')}</span>
                      </section>
                    )}
                  </>
                }
                side={
                  <>
                    <div className="panel stack fqm-pev-join">
                      <span className="h3">Save your seat</span>
                      <GuestRsvpForm eventId="preview" />
                    </div>
                    <div className="panel stack">
                      <span className="k">Host</span>
                      <span className="t1">You</span>
                      <span className="t2">Meet the regulars before you go.</span>
                    </div>
                  </>
                }
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
