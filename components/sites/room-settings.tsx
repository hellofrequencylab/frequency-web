'use client'

import { Input } from '@/components/ui/field'
import { Select } from '@/components/ui/select'

import { useState } from 'react'
import { shiftDay, type Agenda, type Room, type Schedule } from '@/lib/sites/room-model'
import type { ChangeRoom } from './room-panel'
import css from './room-panel.module.css'

const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))
const hhmm = (n: number) => String(Math.floor(n / 60) % 24).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0')
type Controls = { ready: boolean; change: ChangeRoom }

export function RoomSettings({ calendar, agenda, ready, change, notice, page }: Controls & {
  calendar: Schedule; agenda: Agenda; notice: string; page: string
}) {
  const [id, setId] = useState(calendar.rooms[0]?.id ?? '')
  const room = calendar.rooms.find(r => r.id === id)
  const [error, setError] = useState('')
  const max = shiftDay(calendar.today, 730)
  return <div className={css.manage}>
    <span className={css.kicker}>Staff tools</span>
    {page === 'rooms' && <><details open>
      <summary>Hours, rates &amp; rooms</summary>
      <label>Edit room<Select value={id} onChange={e => setId(e.target.value)}>
        {calendar.rooms.map(r => <option key={r.id} value={r.id}>{r.name}{r.mode === 'closed' ? ' · Closed' : ''}</option>)}
        <option value="">Add a room</option>
      </Select></label>
      <EditRoom key={id + '-' + room?.revision + '-' + calendar.rooms.length} room={room} ready={ready} change={change} />
      {notice && <p>{notice}</p>}
    </details>
    <details>
      <summary>Block a date or time</summary>
      <p>Use this for outside bookings and closures. Existing reservations stay protected. For a full day, leave both times at midnight.</p>
      <form className={css.split} onSubmit={async e => {
        e.preventDefault()
        const form = new FormData(e.currentTarget)
        const minute = minutes(String(form.get('from')))
        const end = minutes(String(form.get('to'))) || 1440
        if (end <= minute) { setError('End time must come after the start.'); return }
        setError('')
        await change({ op: 'block', room: form.get('room') || null, day: form.get('date'), minute, duration: end - minute }, 'Calendar blocked.')
      }}>
        <label>Room<Select name="room" defaultValue={calendar.rooms[0]?.id}>
          {calendar.rooms.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
          <option value="">All rooms</option>
        </Select></label>
        <label>Date<Input name="date" type="date" required min={calendar.today} max={max} defaultValue={calendar.day} /></label>
        <label>From<Input type="time" name="from" defaultValue="00:00" required /></label>
        <label>Until<Input type="time" name="to" defaultValue="00:00" required /></label>
        <button disabled={!ready}>Block time</button>
      </form>
      {(error || notice) && <p>{error || notice}</p>}
    </details>
    </>}
    {page === 'rates' && <details open>
      <summary>Member pricing</summary>
      <p>Give an existing Frequency profile the Collective rate through a specific date. This does not create a subscription or charge a card.</p>
      <form className={css.split} onSubmit={async e => {
        e.preventDefault()
        const form = new FormData(e.currentTarget)
        await change({ op: 'rate', handle: String(form.get('handle')).trim().replace(/^@/, ''), day: form.get('until'), remove: false }, 'Member rate updated.')
      }}>
        <label>Frequency handle<Input name="handle" required maxLength={80} placeholder="@handle" /></label>
        <label>Valid through<Input type="date" name="until" required min={calendar.today} max={max} /></label>
        <button disabled={!ready}>Apply rate</button>
      </form>
      {agenda.members?.map(m => <div key={m.handle} className={css.line}>
        <span>@{m.handle} · through {m.until}</span>
        <button disabled={!ready} onClick={() => change({ op: 'rate', handle: m.handle, day: calendar.today, remove: true }, 'Manual member rate removed.')}>Remove</button>
      </div>)}
      {notice && <p>{notice}</p>}
    </details>}
  </div>
}

function EditRoom({ room, ready, change }: Controls & { room?: Room }) {
  const [schedule, setSchedule] = useState(!!room?.hours)
  const [open, setOpen] = useState(days.map((_, i) => !!room?.hours?.[i]))
  return <form onSubmit={async e => {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const hours = schedule ? days.map((_, i) => open[i]
      ? [minutes(String(form.get('start' + i))), minutes(String(form.get('end' + i))) || 1440] : null) : null
    await change({
      op: 'save', room: room?.id, revision: room?.revision, name: form.get('name'), mode: form.get('mode'),
      rate: Math.round(Number(form.get('rate')) * 100), memberRate: Math.round(Number(form.get('memberRate')) * 100),
      before: Number(form.get('before')), after: Number(form.get('after')), hours,
    }, 'Room saved. Review any existing holds affected by the new rules.')
  }}>
    <div className={css.split}>
      <label>Room name<Input name="name" defaultValue={room?.name} maxLength={65} required /></label>
      <label>Availability<Select name="mode" defaultValue={room?.mode ?? 'closed'}>
        <option value="review">Staff confirms</option>
        <option value="closed">Closed to requests</option>
      </Select></label>
      <label>Standard $/hour<Input type="number" name="rate" min={1} max={10000} step=".01" required defaultValue={room && room.rate / 100} /></label>
      <label>Member $/hour<Input type="number" name="memberRate" min={1} max={10000} step=".01" required defaultValue={room && room.memberRate / 100} /></label>
      <label>Setup minutes<Input type="number" name="before" min={0} max={120} required defaultValue={room?.before ?? 0} /></label>
      <label>Cleanup minutes<Input type="number" name="after" min={0} max={120} required defaultValue={room?.after ?? 0} /></label>
    </div>
    <p>Setup and cleanup reserve extra time at no charge. Changes apply to new requests. Confirmed bookings stay on the calendar.</p>
    <label><Input type="checkbox" checked={schedule} onChange={e => setSchedule(e.target.checked)} /> Set weekly hours</label>
    {!schedule && <p>Online rentals and sessions stay closed until you add weekly hours.</p>}
    {schedule && <>
      <p>Check each open day. A closing time of midnight means the end of the day. All times are Pacific.</p>
      {days.map((d, i) => {
        const hours = room?.hours?.[i]
        return <div className={css.line} key={d}>
          <label><Input type="checkbox" checked={open[i]} onChange={e => {
            const checked = e.target.checked
            setOpen(prev => prev.map((value, j) => i === j ? checked : value))
          }} /> {d}</label>
          {open[i] && <div className={css.split}>
            <Input aria-label={d + ' opens'} name={'start' + i} type="time" required defaultValue={hours ? hhmm(hours[0]) : ''} />
            <Input aria-label={d + ' closes'} name={'end' + i} type="time" required defaultValue={hours ? hhmm(hours[1]) : ''} />
          </div>}
        </div>
      })}
    </>}
    <button className={css.primary} disabled={!ready || (schedule && !open.some(Boolean))}>Save room</button>
  </form>
}
