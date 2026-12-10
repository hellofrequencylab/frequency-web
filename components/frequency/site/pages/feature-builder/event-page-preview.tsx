'use client'

// THE EVENT PAGE PREVIEW (owner 2026-12-10: "I want the event to look like an event on Frequency"). Post Your Event and
// Start a Series fill in the real public event page as people type: the same hero component the share URL renders
// (FqPublicEventHero), the same members kit sheets, the same date chip and date line helpers, and the real guest RSVP
// box, made inert. Nothing here is a mock of the page; only the browser bar around it and the "pick a cover" hint on the
// empty poster are the builder's own. A picked builder cover (LIVE-3482) fills the poster and backdrop as it will live.
//
// The page is drawn at its real width (1040 on a laptop, a phone's width below 860) and scaled to fit the column, so
// the poster sits beside the facts exactly as guests will see it. Styles: feature-studio.css (fb-evp-*), the page's
// own look comes from members-b.css untouched.
import { useEffect, useRef, useState } from 'react'
import '@/app/themes/active/kit-members'
import '@/app/themes/active/members-b'
import { FqPublicEventHero } from '@/components/frequency/members/event/public-event-hero'
import { GuestRsvpForm } from '@/components/events/guest-rsvp-form'
import { eventDateBadge, formatEventDateTime, slugify } from '@/lib/utils'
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
  const coverStyle = coverSrc ? { backgroundImage: `url('${coverSrc}')` } : undefined
  const where = place.trim()
  const about = line.trim()
  const iso = startsAt(date, time)
  const chip = iso ? eventDateBadge(iso) : null
  const at = clock12(time)
  const series = repeatDay !== undefined
  const weekly = series ? DAY_NAMES[repeatDay] : undefined
  const dayOnly = iso ? new Date(iso).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : ''
  const when = series
    ? weekly ? `Every ${weekly}${at ? ` at ${at}` : ''}` : ''
    : iso ? (at ? formatEventDateTime(iso) : dayOnly) : ''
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
          <div data-kit="members" className="fqm-public fqm-pe fb-evp">
            <div className="fqm-pe-backdrop" style={coverStyle} aria-hidden />
            <div className="wrap fqm-pe-wrap">
              <span className="meta fqm-back">← Back to Events</span>
              <FqPublicEventHero
                cover={coverStyle}
                modeLabel={online ? 'Online' : 'In person'}
                kicker={series ? 'Weekly · Gathering' : 'Gathering'}
                title={name || ghost(series ? 'Your series name' : 'Your event name')}
                titleAs="p"
                dateChip={chip ?? { month: 'DATE', day: '--' }}
                whenLine={when || ghost(series ? 'Which day, and what time' : 'When it happens')}
                where={where || ghost('Where it happens')}
                host={{ name: 'you', href: '#' }}
                going={null}
                join={
                  <div className="panel stack fqm-pe-join">
                    <span className="h3">Save your seat</span>
                    <GuestRsvpForm eventId="preview" />
                  </div>
                }
              />
              <div className="ap-cols sec">
                <div className="stack fqm-secs">
                  <section className="panel stack">
                    <span className="h2">About</span>
                    <p className="body fqm-pre">{about || ghost('One line about what to expect.')}</p>
                  </section>
                  <section className="panel stack">
                    <span className="h2">Where</span>
                    <span className="body">{where || ghost('Where it happens')}</span>
                  </section>
                </div>
                <aside className="side">
                  <div className="panel stack">
                    <span className="k">Host</span>
                    <span className="t1">You</span>
                    <span className="t2">Meet the regulars before you go.</span>
                  </div>
                  <div className="panel stack">
                    <span className="k">New to Frequency?</span>
                    <span className="t2">
                      Frequency is where people near you meet in person, again and again. RSVP as a guest, and the
                      confirmation email has a link to make your account. Your RSVP or ticket comes with you.
                    </span>
                  </div>
                </aside>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
