'use client'

import { Input } from '@/components/ui/field'
import { Select } from '@/components/ui/select'

import { type ReactNode, useEffect, useState, useSyncExternalStore } from 'react'
import { roomRequest } from '@/lib/sites/room-actions'
import {
  clock, dateTime, money, roomPath, roomPages, selectionUrl, shiftDay,
  type Agenda, type Schedule, type Selection, type Visit,
} from '@/lib/sites/room-model'
import { PractitionerCalendar } from './practitioner-calendar'
import { RoomSettings } from './room-settings'
import css from './room-panel.module.css'

const periods = ['Early', 'Morning', 'Afternoon', 'Evening']
const periodOf = (minute: number) => minute < 480 ? 0 : minute < 720 ? 1 : minute < 1020 ? 2 : 3
const displayDay = (day: string) => new Intl.DateTimeFormat('en-US', {
  weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC',
}).format(new Date(day + 'T12:00:00Z'))
type View = { calendar: Schedule; agenda: Agenda | null; key: string }
const readSection = () => window.location.hash.slice(1)
const serverSection = () => ''
function subscribeSection(callback: () => void) {
  window.addEventListener('hashchange', callback)
  return () => window.removeEventListener('hashchange', callback)
}
const dayInCarlsbad = (iso: string) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Los_Angeles' }).format(new Date(iso))
type Props = { origin?: string; initial?: Selection; contact?: string; firstView?: string; appointments?: ReactNode }
export function RoomPanel({ origin, contact, firstView, appointments, initial = { duration: 60 } }: Props) {
  const publicView = origin !== undefined
  const hash = useSyncExternalStore(subscribeSection, readSection, serverSection)
  const [choice, setChoice] = useState(initial)
  const [view, setView] = useState<View | null>(null)
  const [reload, setReload] = useState(0)
  const [issue, setIssue] = useState('')
  const [notice, setNotice] = useState('')
  const [headcount, setHeadcount] = useState('')
  const [setup, setSetup] = useState('')
  const [saving, setSaving] = useState(false)
  const [period, setPeriod] = useState<number | null>(initial.minute == null ? null : periodOf(initial.minute))
  const { day, duration, minute } = choice
  const key = [day, duration, reload].join('-')
  useEffect(() => {
    let active = true
    let sequence = 0
    async function refresh() {
      const requestId = ++sequence
      try {
        const schedule = await roomRequest({ op: 'list', duration, day }, publicView)
        if (!active || requestId !== sequence) return
        if ('error' in schedule) { setView(null); setIssue(schedule.error); return }
        if (!('rooms' in schedule.data)) return
        const response = publicView ? null : await roomRequest({ op: 'agenda' })
        if (!active || requestId !== sequence) return
        if (response && 'error' in response) { setView(null); setIssue(response.error); return }
        const agenda = response && 'items' in response.data ? response.data : null
        setView({ calendar: schedule.data, agenda, key })
        setIssue('')
      } catch {
        if (active && requestId === sequence) { setView(null); setIssue('Could not load the calendar. Please try again.') }
      }
    }
    void refresh()
    const onFocus = () => { if (!document.hidden) void refresh() }
    document.addEventListener('visibilitychange', onFocus)
    const timer = setInterval(onFocus, 60000)
    return () => {
      active = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onFocus)
    }
  }, [key, day, duration, publicView])

  const calendar = view?.calendar
  const rooms = calendar?.rooms.filter(r => r.mode === 'review') ?? []
  const selected = choice.room ? rooms.find(r => r.id === choice.room) : rooms[0]
  const current = view?.key === key && !issue
  const ready = current && !saving
  const open = !!selected?.hours?.some(Boolean)
  const starts = current && open ? selected?.times ?? [] : []
  const valid = minute !== undefined && starts.includes(minute)
  const group = period !== null && starts.some(t => periodOf(t) === period)
    ? period : periodOf(starts.find(t => t >= 480) ?? starts[0] ?? 0)
  const Heading = publicView ? 'h2' : 'h1'
  const Subheading = publicView ? 'h3' : 'h2'
  function pick(next: Partial<Selection>) {
    setChoice({ ...choice, minute: undefined, ...next })
    setNotice('')
    setPeriod(null)
  }
  async function change(input: Record<string, unknown>, success: string) {
    if (saving || publicView) return false
    setSaving(true)
    try {
      const result = await roomRequest(input)
      if ('error' in result) { setNotice(result.error); return false }
      if (!('ok' in result.data)) { setNotice('Please refresh the calendar.'); return false }
      const expires = result.data.expires
      setNotice(result.data.status === 'requested' && expires
        ? 'Time held until ' + dateTime(expires) + ' Pacific. Watch for staff confirmation.' : success)
      if (input.op === 'book') {
        setHeadcount(''); setSetup('')
        window.location.hash = 'reservations'
      }
      setChoice(c => ({ ...c, minute: undefined }))
      return true
    } catch {
      setNotice('Connection interrupted. Check your reservations before trying again.')
      return false
    } finally {
      setSaving(false)
      setReload(v => v + 1)
    }
  }
  const agenda = publicView ? null : view?.agenda ?? null
  const manager = !!agenda?.manager
  const { pages, role, practitioner, editsServices } = roomPages(agenda)
  const fallback = initial.room ? 'rent' : firstView ?? pages[0][0]
  const [section, title, intro] = pages.find(p => p[0] === (publicView ? 'rent' : hash)) ??
    pages.find(p => p[0] === fallback) ?? pages[0]
  const holds = agenda?.items.filter(item => item.status === 'requested') ?? []
  const own = agenda?.items.filter(item => item.own) ?? []
  const personal = agenda?.personal
  const visits = section === 'requests' && manager ? holds : own
  const personalView = practitioner && ['hours', 'connections','schedule'].includes(section)
  const visible = agenda && calendar && !issue
  const filterDay = day ?? calendar?.day
  const roomVisits = agenda?.items.filter(item => dayInCarlsbad(item.starts) === filterDay) ?? []
  const sessions = personal?.sessions.filter(item => dayInCarlsbad(item.a) === filterDay) ?? []
  const startOfStrip = calendar && (calendar.day > shiftDay(calendar.today, 84) ? shiftDay(calendar.today, 84) : calendar.day)
  return (
    <section className={css.wrap} aria-label="Room reservations" id="reserve">
      <header className={css.header}>
        <div>
          <span className={css.kicker}>{publicView ? 'Healing Collective · Carlsbad' : agenda ? role + ' · Private' : 'Healing Collective'}</span>
          <Heading>{publicView ? 'Reserve a room' : agenda ? title : 'Scheduling'}</Heading>
          {(publicView || agenda) && <p className={css.intro}>{intro}</p>}
        </div>
        {publicView && <a href={origin + roomPath + '?view=reservations'}>My bookings ↗</a>}
      </header>
      {agenda && <nav className={css.tabs} aria-label="Scheduling pages" onClick={() => setNotice('')}>
        {pages.map(([target, label]) => <a key={target} href={'#' + target}
          aria-current={target === section ? 'page' : undefined}>
          {label}{target === 'requests' && holds.length > 0 && <span>{holds.length}</span>}
        </a>)}
      </nav>}
      {notice && <p className={css.notice} role="status">{notice}</p>}
      {issue && <div role="alert">{issue} <button onClick={() => {
        pick({ day: undefined, room: undefined }); setIssue(''); setReload(v => v + 1)
      }}>Refresh</button></div>}
      {!calendar && !issue && <p role="status">Checking the room calendar…</p>}
      {calendar && section === 'rent' && <div className={css.layout}>
        <aside>
          <Subheading className={css.sectionTitle}>Choose a room</Subheading>
          {rooms.map(r => (
            <button key={r.id} className={css.room} aria-pressed={r.id === selected?.id}
              onClick={() => pick({ room: r.id })}>
              <strong>{r.name}</strong>
              <small>{money(r.rate)}/hr · Members {money(r.memberRate)}/hr</small>
            </button>
          ))}
          {!rooms.length && <p>No rooms are accepting requests right now.</p>}
          <p>{rooms.some(r => r.hours?.some(Boolean)) ? 'We hold your time for staff review until setup begins or 24 hours pass, whichever comes first.' : 'Send your preferred date and start and end times in Pacific time. We’ll contact you to confirm availability.'}</p>
        </aside>
        <div className={css.picker} aria-busy={!current}>
          {selected && !open ? <div className={css.wait}>
            <span className={css.kicker}>{selected.name}</span>
            <Subheading className={css.sectionTitle}>Hours are being arranged</Subheading>
            <p>Tell us how much time you need for setup and cleanup. For members, billing starts at the scheduled event time.</p>
            {contact && <a className={css.primary} href={contact}>Ask about this room</a>}
          </div> : <>
          <div className={css.split}>
            <label>Date · Pacific time<Input type="date" min={calendar.today} max={shiftDay(calendar.today, 90)}
              value={day ?? calendar.day} onChange={e => {
                const value = e.target.value
                if (value >= calendar.today && value <= shiftDay(calendar.today, 90)) pick({ day: value })
              }} /></label>
            <label>Length<Select value={duration} onChange={e => pick({ duration: +e.target.value })}>
              {Array.from({ length: 8 }, (_, i) => <option key={i} value={(i + 1) * 60}>{i + 1} {i ? 'hours' : 'hour'}</option>)}
            </Select></label>
          </div>
          {startOfStrip && <div className={css.week}>
            {Array.from({ length: 7 }, (_, i) => {
              const d = shiftDay(startOfStrip, i)
              return <button key={d} onClick={() => pick({ day: d })} aria-pressed={d === (day ?? calendar.day)}
                aria-label={displayDay(d)}><small>{displayDay(d).slice(0, 3)}</small>{Number(d.slice(-2))}</button>
            })}
          </div>}
          {!selected ? <p>Select a room to see times.</p> : !current ? <p>{issue || 'Checking times…'}</p> :
            !starts.length ? <p>No times fit this date and length. Try another date or a shorter stay.</p> :
            <>
              <Subheading className={css.sectionTitle}>Request a start time</Subheading>
              <div className={css.actions}>
                {periods.map((label, i) => <button key={label} disabled={!starts.some(t => periodOf(t) === i)}
                  aria-pressed={i === group} onClick={() => { pick({}); setPeriod(i) }}>{label}</button>)}
              </div>
              <div className={css.times}>{starts.filter(t => periodOf(t) === group).map(t =>
                <button key={t} aria-pressed={t === minute} onClick={() => { pick({ minute: t }); setPeriod(group) }}>{clock(t)}</button>)}</div>
            </>}
          </>}
          {current && minute !== undefined && !valid && <p role="alert">That start time is unavailable. Choose another time.</p>}
          {valid && selected && selected.price !== null && <div className={css.summary} aria-live="polite">
            <strong>{selected.name} · {displayDay(calendar.day)}</strong>
            <span>{clock(minute)} – {clock(minute + duration)} Pacific</span>
            <span>{money(selected.price)} {selected.member ? 'member total' : 'standard total'}
              {publicView && ' · ' + money(selected.memberRate * duration / 60) + ' for members'}</span>
            <small>Payment is arranged separately. {publicView && 'Sign in to verify your rate and place a hold.'}</small>
            {publicView
              ? <a className={css.primary} href={(origin ?? '') + selectionUrl({ room: selected.id, day: calendar.day, minute, duration })}>Continue to review →</a>
              : <form onSubmit={e => {
                e.preventDefault()
                void change({
                op: 'book', room: selected.id, day: calendar.day, minute, duration, price: selected.price, revision: selected.revision,
                ...(headcount ? { headcount: Number(headcount) } : {}), ...(setup.trim() ? { setup: setup.trim() } : {}),
              }, 'Reservation requested.')
            }}>
              <label>People attending (optional)<Input type="number" min="1" max="999" value={headcount} onChange={e => setHeadcount(e.target.value)} /></label>
              <label>Setup or equipment (optional)<Input maxLength={400} placeholder="Chairs, mats or setup time" value={setup} onChange={e => setSetup(e.target.value)} /></label>
              <small>Please leave out client names and health details.</small>
              <button type="submit" className={css.primary} disabled={!ready}>{saving ? 'Saving…' : 'Hold this time'}</button>
            </form>}
          </div>}
        </div>
      </div>}
      {visible && agenda && calendar && <>
        {((section === 'requests' && manager) || ['reservations', 'schedule'].includes(section)) &&
          <section className={css.agenda} aria-label="Room bookings">
            <h2>{section === 'requests' ? 'Awaiting review' : 'My room rentals'}</h2>
            {!visits.length && <p>{section === 'requests' ? 'No room requests to review.' : 'No upcoming room rentals.'}</p>}
            {visits.map(item => <Reservation key={item.id} item={item} manager={manager && section === 'requests'} ready={ready} change={change} />)}
            {section !== 'requests' && <a href="#rent">Find a room</a>}
          </section>}
        {section === 'reservations' && appointments}
        {manager && section === 'calendar' && <section className={css.agenda} aria-label="Room calendar">
          <label>Date · Pacific time<Input type="date" value={filterDay} min={calendar.today} max={shiftDay(calendar.today, 90)}
            onChange={e => { if (e.target.value) pick({ day: e.target.value }) }} /></label>
          <h2>{displayDay(filterDay ?? calendar.today)}</h2>
          {calendar.rooms.map(r => {
            const booked = roomVisits.filter(v => v.name === r.name)
            const appointments = sessions.filter(s => s.room === r.name)
            return <section key={r.id} className={css.roomBlock}>
              <h3>{r.name}</h3>
              {r.mode === 'closed' && <p>Closed to new bookings</p>}
              {!booked.length && !appointments.length && r.mode === 'review' && <p>No room bookings this day.</p>}
              {booked.map(item => <Reservation key={item.id} item={item} manager ready={ready} change={change} />)}
              {appointments.map(item => <article key={item.id} className={css.line}>
                <div><strong>{item.name || 'Session'} · {item.status === 'pending' ? 'Pending' : 'Confirmed'}</strong>
                <p>{dateTime(item.a)} – {dateTime(item.b)} Pacific</p><small>{item.people.join(' · ')}</small></div>
              </article>)}
            </section>
          })}
          <a href="#rooms">Block a date or change room hours</a>
        </section>}
        {personal && (personalView || (section === 'services' && editsServices)) &&
          <PractitionerCalendar key={section} page={section} personal={section === 'schedule' ?
            { ...personal, sessions: personal.sessions.filter(s => !manager || s.mine) } : personal}
            schedule={calendar} ready={ready} change={change} notice={notice} />}
        {manager && ['rooms','rates'].includes(section) && <RoomSettings key={section} page={section} calendar={calendar}
          agenda={agenda} ready={ready} change={change} notice={notice} />}
      </>}
    </section>
  )
}

export type ChangeRoom = (input: Record<string, unknown>, success: string) => Promise<boolean>
function Reservation({ item, manager, ready, change }: {
  item: Visit; manager: boolean; ready: boolean; change: ChangeRoom
}) {
  const [asking, setAsking] = useState(false)
  const pending = item.status === 'requested'
  const blocked = item.status === 'blocked'
  return <article className={css.line}>
    <div>
      <strong>{item.name} · {pending ? 'On hold' : blocked ? 'Closed' : 'Confirmed'}</strong>
      <p>{dateTime(item.starts)} – {dateTime(item.ends)} Pacific</p>
      {item.price !== null && <small>{item.guest && item.guest + ' · '}{money(item.price)} {item.member ? 'member' : 'standard'}</small>}
      {item.headcount && <p>Attending · {item.headcount}</p>}
      {item.setup && <p>{item.setup}</p>}
      {pending && item.expires && <p>Confirm by {dateTime(item.expires)} Pacific</p>}
    </div>
    <div className={css.actions}>
      {asking ? <>
        <button disabled={!ready} onClick={() => change({ op: 'cancel', id: item.id }, 'Time released.')}>Yes, release time</button>
        <button onClick={() => setAsking(false)}>Keep</button>
      </> : <>
        {manager && pending && <button className={css.primary} disabled={!ready}
          onClick={() => change({ op: 'approve', id: item.id }, 'Reservation confirmed.')}>Confirm</button>}
        <button disabled={!ready} onClick={() => setAsking(true)}>{blocked ? 'Reopen' : pending && manager ? 'Decline' : pending ? 'Release hold' : 'Cancel'}</button>
      </>}
    </div>
  </article>
}
