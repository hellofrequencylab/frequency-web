'use client'

import { Input } from '@/components/ui/field'
import { Select } from '@/components/ui/select'

import { useEffect, useState } from 'react'
import { roomRequest } from '@/lib/sites/room-actions'
import {
  clock, dateTime, money, roomPath, selectionUrl, shiftDay,
  type Agenda, type Schedule, type Selection, type Visit,
} from '@/lib/sites/room-model'
import { LookInside } from './collective-details'
import { RoomSettings } from './room-settings'
import css from './room-panel.module.css'

const periods = ['Early', 'Morning', 'Afternoon', 'Evening']
const periodOf = (minute: number) => minute < 480 ? 0 : minute < 720 ? 1 : minute < 1020 ? 2 : 3
const displayDay = (day: string) => new Intl.DateTimeFormat('en-US', {
  weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC',
}).format(new Date(day + 'T12:00:00Z'))
type View = { calendar: Schedule; agenda: Agenda | null; key: string }
type Props = { origin?: string; initial?: Selection }
export function RoomPanel({ origin, initial = { duration: 60 } }: Props) {
  const publicView = origin !== undefined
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
    async function refresh() {
      try {
        const schedule = await roomRequest({ op: 'list', duration, day }, publicView)
        if (!active) return
        if ('error' in schedule) { setIssue(schedule.error); return }
        if (!('rooms' in schedule.data)) return
        const response = publicView ? null : await roomRequest({ op: 'agenda' })
        if (!active) return
        if (response && 'error' in response) { setIssue(response.error); return }
        const agenda = response && 'items' in response.data ? response.data : null
        setView({ calendar: schedule.data, agenda, key })
        setIssue('')
      } catch {
        if (active) setIssue('Could not load the calendar. Please try again.')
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
  const starts = current ? selected?.times ?? [] : []
  const valid = minute !== undefined && starts.includes(minute)
  const group = period !== null && starts.some(t => periodOf(t) === period)
    ? period : periodOf(starts.find(t => t >= 480) ?? starts[0] ?? 0)
  const Heading = publicView ? 'h2' : 'h1'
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
      if (input.op === 'book') { setHeadcount(''); setSetup('') }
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
  const agenda = view?.agenda
  const manager = !!agenda?.manager
  const startOfStrip = calendar && (calendar.day > shiftDay(calendar.today, 84) ? shiftDay(calendar.today, 84) : calendar.day)
  return (
    <section className={css.wrap} data-rentals={publicView || undefined} aria-label="Room reservations" id="reserve">
      <header className={css.header}>
        <div>
          <span className={css.kicker}>Healing Collective · Carlsbad</span>
          <Heading>{manager ? 'Room reservations' : 'Reserve a room'}</Heading>
        </div>
        {publicView ? <a href={(origin ?? '') + roomPath}>My reservations ↗</a> :
          <a href="#reservations">{manager ? 'Review requests' : 'My reservations'} ↓</a>}
      </header>
      {notice && <p className={css.notice} role="status">{notice}</p>}
      {issue && <div role="alert">{issue} <button onClick={() => {
        pick({ day: undefined, room: undefined }); setIssue(''); setReload(v => v + 1)
      }}>Refresh</button></div>}
      {!calendar && !issue && <p role="status">Checking the room calendar…</p>}
      {calendar && <div className={css.layout}>
        <aside>
          <h3>Choose a room</h3>
          <small>Tap an icon to look inside.</small>
          {rooms.map(r => (
            <div key={r.id} className={css.roomRow}>
            <LookInside name={r.name}/>
            <button type="button" className={css.room} aria-pressed={r.id === selected?.id}
              onClick={() => pick({ room: r.id })}>
              <strong>{r.name}</strong>
              <small>{money(r.rate)}/hr · Members {money(r.memberRate)}/hr</small>
            </button>
            </div>
          ))}
          {!rooms.length && <p>No rooms are accepting requests right now.</p>}
          <p>We hold your time while staff reviews the request. Unconfirmed holds expire after 24 hours or when setup starts, whichever comes first.</p>
        </aside>
        <div className={css.picker} aria-busy={!current}>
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
              <h3>Request a start time</h3>
              {!selected.hours && <p>Hours are by arrangement. Staff will verify your time and any outside bookings.</p>}
              <div className={css.actions}>
                {periods.map((label, i) => starts.some(t => periodOf(t) === i) && <button key={label}
                  aria-pressed={i === group} onClick={() => { pick({}); setPeriod(i) }}>{label}</button>)}
              </div>
              <div className={css.times}>{starts.filter(t => periodOf(t) === group).map(t =>
                <button key={t} aria-pressed={t === minute} onClick={() => { pick({ minute: t }); setPeriod(group) }}>{clock(t)}</button>)}</div>
            </>}
          {current && minute !== undefined && !valid && <p role="alert">That start time is unavailable. Choose another time.</p>}
          {valid && selected && selected.price !== null && <div className={css.summary}>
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
      {agenda && calendar && <>
        <section className={css.agenda} id="reservations">
          <h3>{manager ? 'Upcoming reservations' : 'My reservations'}</h3>
          {!agenda.items.length && <p>No upcoming reservations.</p>}
          {agenda.items.map(item => <Reservation key={item.id} item={item} manager={manager} ready={ready} change={change} />)}
          {notice && <p className={css.notice}>{notice}</p>}
        </section>
        {manager && <RoomSettings calendar={calendar} agenda={agenda} ready={ready} change={change} notice={notice} />}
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
        <button disabled={!ready} onClick={() => setAsking(true)}>{blocked ? 'Reopen' : pending && manager ? 'Decline' : 'Cancel'}</button>
      </>}
    </div>
  </article>
}
