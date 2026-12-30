'use client'
import { useState } from 'react'
import { Input } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import { exactSlotTime } from '@/lib/spaces/booking-clock'
import { HOME_TZ } from '@/lib/time/home-zone'
import css from './sales.module.css'

const zones = [
  HOME_TZ,
  'America/Denver',
  'America/Chicago',
  'America/New_York',
  'Europe/London',
  'Europe/Paris',
  'Asia/Kolkata',
  'Asia/Tokyo',
  'Australia/Sydney',
  'Pacific/Auckland',
  'UTC',
]
const lengths = [15, 30, 45, 60, 75, 90, 120]

export function openings(
  date: string,
  begin: string,
  end: string,
  minutes: number,
  gap: number,
  zone: string,
) {
  const [year, month, day] = date.split('-').map(Number)
  const read = (input: string) => {
    const [hours, minutes] = input.split(':').map(Number)
    return hours * 60 + minutes
  }
  const start = read(begin),
    stop = read(end)
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    year < 1900 ||
    !lengths.includes(minutes) ||
    ![0, 5, 10, 15, 30].includes(gap) ||
    !zones.includes(zone) ||
    ![begin, end].every((t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t))
  )
    return []
  const slots: number[] = []
  for (let m = start; m + minutes <= stop && slots.length < 3; m += minutes + gap) {
    const at = exactSlotTime(year, month, day, m, zone)
    const until = exactSlotTime(year, month, day, m + minutes, zone)
    if (at !== null && until !== null && until - at === minutes * 60000) slots.push(at)
  }
  return slots
}

export function TimePlanner({ book }: { book: boolean }) {
  const [name, setName] = useState(book ? 'Intro session' : 'Community class')
  const [day, setDay] = useState(''),
    [begin, setBegin] = useState('09:00'),
    [end, setEnd] = useState('12:00')
  const [duration, setLength] = useState(45),
    [buffer, setGap] = useState(0)
  const [local, setLocal] = useState(zones[0]),
    [visitor, setVisitor] = useState(zones[3])
  const [pending, setPending] = useState(false),
    [error, setError] = useState('')
  const date = day || '2027-01-12'
  const options = openings(date, begin, end, duration, buffer, local)
  const fmt = (timeZone: string) =>
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZoneName: 'short',
    })
  const home = fmt(local),
    away = fmt(visitor)
  async function download(ms: number) {
    if (pending || !name.trim() || !day) return
    setPending(true)
    setError('')
    try {
      const { buildVevent } = await import('@/lib/events/ics-fields')
      const event = buildVevent({
        uid: crypto.randomUUID(),
        summary: '[Draft] ' + name.trim(),
        start: new Date(ms),
        end: new Date(ms + 60000 * duration),
        tentative: true,
        description: 'Personal planning copy. No reservation or invitation has been made.',
      })
      const data = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//Frequency//Planner//EN',
        ...event,
        'END:VCALENDAR',
        '',
      ].join('\r\n')
      const a = document.createElement('a')
      a.href = URL.createObjectURL(new Blob([data], { type: 'text/calendar;charset=utf-8' }))
      a.download = 'frequency-draft.ics'
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 30000)
    } catch {
      setError('Could not save this calendar file. Check your connection and try again.')
    } finally {
      setPending(false)
    }
  }
  const choices = zones.map((zone) => (
    <option key={zone} value={zone}>
      {zone.replaceAll('_', ' ')}
    </option>
  ))
  return (
    <section
      id="openings"
      className={`${css.example} ${css.planner}`}
      aria-label="Plan a time"
      data-private="true"
    >
      <div>
        <span className={css.kicker}>On this device</span>
        <h2>{book ? 'When can clients book?' : 'Plan a class'}</h2>
        <p>
          Compare both clocks and save a draft to your calendar. This example doesn’t check real availability,
          book a room or send invitations.
        </p>
        <div className="mt-5 grid min-w-0 gap-3">
          <label>
            {book ? 'Service' : 'Class'}
            <Input variant="seamless" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label>
            Date
            <Input
              variant="seamless"
              type="date"
              min="1900-01-01"
              max="9999-12-31"
              value={day}
              onChange={(e) => setDay(e.target.value)}
            />
          </label>
          <label>
            Host time zone
            <Select variant="seamless" value={local} onChange={(e) => setLocal(e.target.value)}>
              {choices}
            </Select>
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label>
              Open
              <Input
                variant="seamless"
                type="time"
                value={begin}
                onChange={(e) => setBegin(e.target.value)}
              />
            </label>
            <label>
              Close
              <Input variant="seamless" type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
            </label>
            <label>
              Duration
              <Select variant="seamless" value={duration} onChange={(e) => setLength(+e.target.value)}>
                {lengths.map((n) => (
                  <option key={n} value={n}>
                    {n} min
                  </option>
                ))}
              </Select>
            </label>
            <label>
              Break
              <Select variant="seamless" value={buffer} onChange={(e) => setGap(+e.target.value)}>
                {[0, 5, 10, 15, 30].map((n) => (
                  <option key={n} value={n}>
                    {n} min
                  </option>
                ))}
              </Select>
            </label>
          </div>
        </div>
      </div>
      <div className="min-w-0">
        <label>
          {book ? 'Client' : 'Guest'} time zone
          <Select variant="seamless" value={visitor} onChange={(e) => setVisitor(e.target.value)}>
            {choices}
          </Select>
        </label>
        <div aria-live="polite" className="mt-5">
          <strong className="break-words">
            {name.trim() || 'Enter a name'} · {duration} min
          </strong>
          {!day && <p>Sample for January 12, 2027. Choose your date to download a draft.</p>}
          {!options.length && <p>No time fits. Try a wider window on the same day or a shorter duration.</p>}
          <ol className="mt-3 grid gap-5">
            {options.map((ms) => (
              <li key={ms} className="grid gap-1">
                <strong>Host · {home.format(ms)}</strong>
                <span>
                  {book ? 'Client' : 'Guest'} · {away.format(ms)}
                </span>
                {day && name.trim() && (
                  <button
                    className={css.link}
                    type="button"
                    disabled={pending}
                    onClick={() => download(ms)}
                    aria-label={'Save calendar draft for ' + home.format(ms)}
                  >
                    Save calendar draft
                  </button>
                )}
              </li>
            ))}
          </ol>
        </div>
        {error && <p role="alert">{error}</p>}
      </div>
    </section>
  )
}
