'use client'

// THE EVENT PAGE PREVIEW (owner 2026-12-10, with a screenshot of a signed-in event page: "This is what the event should
// look like"). Post Your Event and Start a Series fill in the Frequency event page as people type, in the member event
// page's shape and the light core look: the app bar, the trail, the wide cover with its In person pill (FqEventCover),
// the GATHERING kicker and title, the date and place lines (FqEventFact), the Starts in countdown beside them, RSVP and
// Share, then the description, Activity and the map card on the left and the RSVP box (the real guest form, inert) and
// Event Details on the right. The real event pages are not touched: this file only draws the preview, reusing the
// member header pieces and the members-b.css rules they wear.
//
// The page is drawn at its real width (1440 on a laptop, a phone's width below 860) and scaled to fit the column.
// Styles: feature-studio.css (fb-evp-*).
import { useEffect, useRef, useState } from 'react'
import '@/app/themes/active/kit-members'
import '@/app/themes/active/members-b'
import { FqEventCover, FqEventFact } from '@/components/frequency/members/event/event-header'
import { FqIcon } from '@/components/frequency/icon'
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

/** The stored shape of an event start: the Pacific wall clock as UTC parts (events.starts_at), so the date reads the
 *  way a posted event's does. Null when the date does not read. */
function startsAt(date: string | null, time: string): string | null {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null
  const iso = `${date}T${/^\d{2}:\d{2}$/.test(time) ? time : '00:00'}:00Z`
  return Number.isNaN(new Date(iso).getTime()) ? null : iso
}

/** The countdown's three units, the member page's way: days, hours and minutes out, or hours, minutes, seconds inside a day. */
function countdown(iso: string | null, now: number): { value: string; label: string }[] | null {
  if (!iso) return null
  // The wall clock is stored as UTC parts; read it as Pacific (UTC-8) to count from now.
  const ms = new Date(iso).getTime() + 8 * 3600_000 - now
  if (ms <= 0) return null
  const s = Math.floor(ms / 1000)
  const d = Math.floor(s / 86400)
  const h = Math.floor((s % 86400) / 3600)
  const m = Math.floor((s % 3600) / 60)
  const pad = (n: number) => String(n).padStart(2, '0')
  return d > 0
    ? [{ value: pad(d), label: 'Days' }, { value: pad(h), label: 'Hrs' }, { value: pad(m), label: 'Min' }]
    : [{ value: pad(h), label: 'Hrs' }, { value: pad(m), label: 'Min' }, { value: pad(s % 60), label: 'Sec' }]
}

const PAGE_WIDE = 1440
const PAGE_PHONE = 400
/** The member app bar's main menu, in its order. */
const APP_MENU = ['Feed', 'Community', 'The Quest', 'You']
const APP_NAV = ['Your Spaces', 'Around You', 'Events', 'Circles', 'Spaces', 'Messages', 'Marketplace', 'Members']

export function EventPagePreview({ title, place, line, time, date, repeatDay, cover }: {
  title: string
  place: string
  line: string
  time: string
  /** The one date (an event), or the next date (a series), as YYYY-MM-DD. */
  date: string | null
  /** A series: the weekday code it repeats on. */
  repeatDay?: string
  /** A builder cover id (lib/feature-builder/covers.ts): the cover wears it, as on the real page. */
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
  const dateLine = iso
    ? new Date(iso).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
    : ''
  const timeLine = at ? `${at} PST` : ''
  const online = /^online$/i.test(where)
  const slug = name ? slugify(name).slice(0, 40) || 'your-event' : series ? 'your-series' : 'your-event'
  const ghost = (text: string) => <span className="fb-evp-ghost">{text}</span>

  // The clock ticks on the client only, so the server and the first paint agree.
  const [now, setNow] = useState<number | null>(null)
  useEffect(() => {
    const first = window.setTimeout(() => setNow(Date.now()), 0)
    const t = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => { window.clearTimeout(first); window.clearInterval(t) }
  }, [])
  const clock = now == null ? null : countdown(iso, now)

  // Fit the page to the column: measure the column, draw the page at its real width, scale it down.
  const frameRef = useRef<HTMLDivElement>(null)
  const pageRef = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState<{ width: number; scale: number; height: number }>({ width: PAGE_WIDE, scale: 0.5, height: 0 })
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
  const isPhone = fit.width === PAGE_PHONE

  return (
    <div className="fb-window fb-evp-window" aria-hidden="true">
      <div className="fb-window-bar"><i /><i /><i /><span className="fb-window-url">frequencylocal.com/events/{slug}</span></div>
      <div ref={frameRef} className="fb-evp-frame" style={fit.height ? { height: fit.height } : undefined}>
        <div ref={pageRef} className="fb-evp-scale" style={{ width: fit.width, transform: `scale(${fit.scale})` }} inert>
          <div data-kit="members" className={isPhone ? 'fb-evp fb-evp-app is-phone' : 'fb-evp fb-evp-app'}>
            {/* The member app bar, drawn: the wordmark, the main menu, search, and the Zap button. */}
            <div className="fb-evp-bar">
              <span className="fb-evp-logo" />
              {isPhone ? null : (
                <>
                  <span className="fb-evp-menu">
                    {APP_MENU.map((m) => <span key={m} className={m === 'Community' ? 'on' : undefined}>{m}</span>)}
                  </span>
                  <span className="fb-evp-search"><FqIcon name="search" /> Search</span>
                </>
              )}
              <span className="fb-evp-zap"><FqIcon name="zap" /> Zap</span>
            </div>

            <div className="fb-evp-body">
              {isPhone ? null : (
                <div className="fb-evp-nav">
                  <span className="fb-evp-create">+ Create</span>
                  {APP_NAV.map((n) => <span key={n}>{n}</span>)}
                </div>
              )}

              <div className="fb-evp-main fqm-evh">
                <div className="fb-evp-trail">
                  <span>Events</span>
                  <span aria-hidden>›</span>
                  <b>{name || (series ? 'Your series' : 'Your event')}</b>
                </div>
                <div className="fb-evp-cover">
                  <FqEventCover
                    src={coverSrc}
                    alt=""
                    focus={null}
                    unoptimized
                    dateDay={chip ? String(chip.day) : '--'}
                    dateMonth={chip?.month ?? 'Date'}
                  />
                  <span className="tag fb-evp-mode">
                    <FqIcon name={online ? 'globe' : 'pin'} /> {online ? 'Online' : 'In person'}
                  </span>
                </div>

                <p className="k fb-evp-kicker">Gathering</p>
                <p className="h1 fb-evp-title">{name || ghost(series ? 'Your series name' : 'Your event name')}</p>

                <div className="event-identity-layout fb-evp-id">
                  <div>
                    <div>
                      <FqEventFact icon="event" className="is-when">
                        <span>{dateLine || ghost(series ? 'The next date' : 'When it happens')}</span>
                        {timeLine ? <span className="fqm-evh-q">{timeLine}</span> : null}
                      </FqEventFact>
                      {online ? (
                        <FqEventFact icon="globe">Online</FqEventFact>
                      ) : (
                        <FqEventFact icon="pin" className="is-where">
                          <span className="fqm-evh-venue">{where || ghost('Where it happens')}</span>
                          {where ? <span className="fqm-evh-dir">Directions</span> : null}
                        </FqEventFact>
                      )}
                      <div className="fqm-evh-by"><p>Hosted by <a>you</a></p></div>
                    </div>
                    {series ? (
                      <FqEventFact className="is-series">
                        <span>{weekly ? `Every ${weekly}` : 'Part of a recurring series'}</span>
                      </FqEventFact>
                    ) : null}
                  </div>
                  {clock ? (
                    <div className="event-identity-aside">
                    <div className="fqm-evh-cd">
                      <span className="k">Starts in</span>
                      <span className="fqm-evh-cd-n">
                        {clock.map((p) => (
                          <span key={p.label} className="fqm-evh-cd-u">
                            <b className="fq-iri-text on-light">{p.value}</b>
                            <i>{p.label}</i>
                          </span>
                        ))}
                      </span>
                      <span className="fqm-evh-cd-facts">
                        <span className="t2"><FqIcon name="qr" /> Check in at the door</span>
                        <span className="t2"><FqIcon name="zap" /> Earn 25 Zaps</span>
                      </span>
                    </div>
                    </div>
                  ) : null}
                </div>

                <div className="fqm-evh-act">
                  <span className="btn pa"><FqIcon name="event" /> RSVP</span>
                  <span className="btn"><FqIcon name="qr" /> Share</span>
                </div>

                <div className="fb-evp-cols">
                  <div className="fb-evp-col">
                    <p className="body fb-evp-about">{about || ghost('One line about what to expect.')}</p>
                    <div className="fb-evp-act">
                      <span className="h3">Activity</span>
                      <div className="panel fb-evp-compose">
                        <span className="t2">Say hi before the event.</span>
                        <span className="fb-evp-post">Post</span>
                      </div>
                      <span className="t2">Quiet so far. Be the first to say hi.</span>
                    </div>
                    {online ? null : (
                      <div className="panel fb-evp-map">
                        <span className="fb-evp-map-addr"><FqIcon name="pin" /> {where || ghost('Where it happens')}</span>
                        <span className="fb-evp-map-art" />
                      </div>
                    )}
                  </div>
                  <div className="fb-evp-col">
                    <span className="h3">RSVP</span>
                    <div className="panel stack fb-evp-rsvp">
                      <GuestRsvpForm eventId="preview" />
                    </div>
                    <div className="panel fb-evp-details">
                      <span className="fb-evp-details-h"><FqIcon name="event" /> Event Details</span>
                      <dl>
                        <dt>Date</dt>
                        <dd>{dateLine || ghost('When it happens')}</dd>
                        <dt>Time</dt>
                        <dd>{timeLine || ghost('What time')}</dd>
                        {series ? (
                          <>
                            <dt>Series</dt>
                            <dd>{weekly ? `Every ${weekly}` : 'Part of a recurring series'}</dd>
                          </>
                        ) : null}
                      </dl>
                      <span className="fb-evp-cal">
                        <span className="btn pa sm"><FqIcon name="event" /> Add to calendar</span>
                        <span className="btn sm">Google</span>
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
