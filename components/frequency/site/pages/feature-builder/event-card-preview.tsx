// The event page preview the two host builders fill in as people type (LIVE-3003): Post Your Event shows the one date,
// Start a Series shows the weekday it repeats on and its next date. Markup only; styles in feature-studio.css.
import { FqIcon } from '@/components/frequency/icon'
import { slugify } from '@/lib/utils'

const DAY_NAMES: Record<string, string> = { MO: 'Monday', TU: 'Tuesday', WE: 'Wednesday', TH: 'Thursday', FR: 'Friday', SA: 'Saturday', SU: 'Sunday' }

/** A 24-hour HH:MM as people say it: 19:30 is 7:30 PM. Empty for an empty time. */
function clock12(time: string): string {
  const m = /^(\d{2}):(\d{2})$/.exec(time)
  if (!m) return ''
  const h = Number(m[1])
  return `${h % 12 || 12}:${m[2]} ${h < 12 ? 'AM' : 'PM'}`
}

/** A YYYY-MM-DD date read as a calendar day (never shifted by the viewer's zone). */
function dayParts(date: string): { mon: string; day: string; long: string } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null
  const d = new Date(`${date}T00:00:00Z`)
  if (Number.isNaN(d.getTime())) return null
  const f = (o: Intl.DateTimeFormatOptions) => d.toLocaleDateString('en-US', { timeZone: 'UTC', ...o })
  return { mon: f({ month: 'short' }), day: f({ day: 'numeric' }), long: f({ weekday: 'short', month: 'short', day: 'numeric' }) }
}

export function EventCardPreview({ title, place, line, time, date, repeatDay }: {
  title: string
  place: string
  line: string
  time: string
  /** The one date (an event), or the next date (a series), as YYYY-MM-DD. */
  date: string | null
  /** A series: the weekday code it repeats on. */
  repeatDay?: string
}) {
  const name = title.trim()
  const where = place.trim()
  const about = line.trim()
  const parts = date ? dayParts(date) : null
  const at = clock12(time)
  const weekly = repeatDay ? DAY_NAMES[repeatDay] : undefined
  const when = repeatDay !== undefined
    ? weekly ? `Every ${weekly}${at ? ` at ${at}` : ''}` : ''
    : parts ? `${parts.long}${at ? ` at ${at}` : ''}` : ''
  const slug = name ? slugify(name).slice(0, 40) || 'your-event' : 'your-event'
  return (
    <div className="fb-window" aria-hidden="true">
      <div className="fb-window-bar"><i /><i /><i /><span className="fb-window-url">frequencylocal.com/events/{slug}</span></div>
      <div className="fb-space-cover fb-event-cover" />
      <div className="fb-event-body">
        <div className="fb-event-top">
          <span className="fb-event-date">
            <small>{parts?.mon ?? 'Date'}</small>
            <b>{parts?.day ?? '--'}</b>
          </span>
          <div>
            <span className="fb-space-kind">{repeatDay !== undefined ? 'Weekly' : 'Event'}</span>
            <p className={name ? 'fb-space-name' : 'fb-space-name fb-ghost'}>{name || (repeatDay !== undefined ? 'Your series' : 'Your event')}</p>
          </div>
        </div>
        <div className="fb-event-meta">
          <span className={when ? undefined : 'fb-ghost'}><FqIcon name="clock" size={14} />{when || 'When it happens'}</span>
          {repeatDay !== undefined && parts ? <span><FqIcon name="event" size={14} />Next: {parts.long}</span> : null}
          <span className={where ? undefined : 'fb-ghost'}><FqIcon name="pin" size={14} />{where || 'Where it happens'}</span>
        </div>
        <p className={about ? 'fb-space-line' : 'fb-space-line fb-ghost'}>{about || 'One line about what to expect.'}</p>
        <div className="fb-space-acts"><span className="fb-plink fb-plink-p">RSVP</span><span className="fb-plink">Share</span></div>
      </div>
    </div>
  )
}
