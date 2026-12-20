'use client'

import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { submitContactForm } from '@/app/(main)/spaces/[slug]/contact-form-actions'
import { Avatar } from '@/components/ui/avatar'
import { Input } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import { practiceAction } from '@/lib/sites/collective-week-actions'
import { lengths, type Practitioner, type PracticeTimes } from '@/lib/sites/collective-week'
import { clock, roomPath, shiftDay, zone } from '@/lib/sites/room-model'
import panel from './room-panel.module.css'
import css from './collective-appointments.module.css'

function Portrait({ person }: { person: Practitioner }) {
  const [broken, setBroken] = useState(false)
  return <span className={css.face} aria-hidden="true" onErrorCapture={() => setBroken(true)}>
    <Avatar name={person.name} src={broken ? null : person.photo} size="xl" />
  </span>
}

export function People({ roster, selected, pick }: {
  roster: Practitioner[]; selected: string; pick: (key: string) => void
}) {
  return <div role="group" aria-label="Choose a practitioner" className={css.grid}>
    {roster.map(p => <button key={p.key} type="button" className={css.person}
      aria-pressed={selected === p.key} onClick={() => pick(p.key)}>
      <Portrait person={p} />
      <strong>{p.name}</strong>
      <small>{p.role}</small>
    </button>)}
  </div>
}

const localDay = () => new Intl.DateTimeFormat('sv-SE',{timeZone:zone}).format(new Date())
const subscribeClock = (update: () => void) => {
  const timer = setInterval(update,60000)
  return () => clearInterval(timer)
}
const currentDates = () => {
  const today = localDay()
  const d = new Date(today + 'T12:00Z').getUTCDay()
  const late = +new Intl.DateTimeFormat('en-GB',{timeZone:zone,hour:'2-digit',hourCycle:'h23'}).format(new Date()) >= 17
  return today + '|' + shiftDay(today, !d ? 1 : late ? (d === 6 ? 2 : 1) : 0)
}
const dayName = (d:string) => new Intl.DateTimeFormat('en-US', {timeZone:'UTC',weekday:'short',month:'short',day:'numeric'})
  .format(new Date(d+'T12:00:00Z'))

export function CollectiveAppointments({ roster, origin, children }: {
  roster: Practitioner[]; origin: string; children?: ReactNode
}) {
  const [sessions, showSessions] = useState(!children)
  if (!roster.length) return children ?? null
  return <div id="appointments" className={css.shell}>
    {children && <div className={css.switcher} role="group" aria-label="Booking type">
      <button type="button" aria-pressed={!sessions} onClick={() => showSessions(false)}>Rent a room</button>
      <button type="button" aria-pressed={sessions} onClick={() => showSessions(true)}>See a practitioner</button>
    </div>}
    {sessions ? <Appointments roster={roster} origin={origin}/> : children}
  </div>
}

function Appointments({ roster, origin }: { roster: Practitioner[]; origin: string }) {
  const [selected, select] = useState(roster[0].key)
  const person = roster.find(p => p.key === selected) ?? roster[0]
  const [today, first] = useSyncExternalStore(subscribeClock,currentDates,()=>'|').split('|')
  const [requested, chooseDay] = useState<string>()
  const day = requested ?? first
  const last = today ? shiftDay(today,90) : ''
  const [minutes, length] = useState(60)
  const [minute, chooseTime] = useState<number | null>(null)
  const [loaded, setLoaded] = useState<{ id: string; data?: PracticeTimes; error?: string }>()
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState('')
  const [error, setError] = useState('')
  const [refresh, setRefresh] = useState(0)
  const key = person.key
  const id = [key, day, minutes, refresh].join(':')
  const times = loaded?.id === id ? loaded.data : undefined
  const current = minute !== null && times?.starts.includes(minute)
  function reset() { chooseTime(null); setError(''); setSent('') }
  useEffect(() => {
    if (!day) return
    let gone = false
    practiceAction({ op:'times', key, day, minutes }).then(res => {
      if (!gone) setLoaded('times' in res ? {id,data:res.times} : {id,error:'error' in res ? res.error : 'Please try again.'})
    }).catch(() => { if (!gone) setLoaded({ id, error:'Could not check times. Please try again.' }) })
    return () => { gone = true }
  }, [key, day, minutes, id])
  return <section aria-label="Practitioner appointments" className={panel.wrap}>
    <div className={panel.header}>
      <div>
        <span className={panel.kicker}>Private sessions · Carlsbad</span>
        <h2>Choose your <em>practitioner.</em></h2>
      </div>
      <a href={origin + roomPath + '?view=practice'}>Manage my hours ↗</a>
    </div>
    <p>Monday through Saturday, 9 am to 6 pm Pacific. The Collective will confirm your session and room.</p>
    <fieldset className={css.body} disabled={sending}>
      <People roster={roster} selected={key} pick={k => { select(k); reset() }}/>
      <div className={css.selection}>
        <div><h3>{person.name}</h3><p>{person.role}</p></div>
        <label>Preferred date<Input type="date" min={today} max={last}
          value={day} onChange={e=>{chooseDay(e.target.value); reset()}}/></label>
        <label>Session length<Select value={minutes} onChange={e=>{length(Number(e.target.value)); reset()}}>
          {lengths.map(m=><option key={m} value={m}>{m} minutes</option>)}
        </Select></label>
      </div>
      {day && <div className={panel.week} aria-label="Dates" role="group">
        {Array.from({length:7},(_,n)=>{
          const d=shiftDay(day,n)
          return <button key={d} type="button" aria-label={dayName(d)} aria-pressed={n===0}
            disabled={d>last || new Date(d+'T12:00Z').getUTCDay()===0}
            onClick={()=>{chooseDay(d);reset()}}><small>{dayName(d).slice(0,3)}</small>{Number(d.slice(-2))}</button>
        })}
      </div>}
      <div role="status">{!day ? 'Pick a date.' : loaded?.id !== id ? 'Checking available times…' :
        loaded.error ? <p>{loaded.error} <button type="button" onClick={()=>setRefresh(v=>v+1)}>Retry</button></p> :
          !times?.starts.length ? 'No times fit this day. Try another date or a shorter session.' :
          <p>{dayName(day)} · Select a start time in Pacific time.</p>}</div>
      {times && <div className={panel.times}>{times.starts.map(m =>
        <button key={m} type="button" aria-pressed={minute === m} onClick={()=>{reset();chooseTime(m)}}>{clock(m)}</button>)}</div>}
      {current && minute !== null && times && !sent && <form key={id+minute} className={css.request} onSubmit={async e=>{
        e.preventDefault()
        if (sending) return
        const data=new FormData(e.currentTarget)
        setSending(true); setError('')
        try {
          const latest=await practiceAction({op:'times', key, day, minutes})
          const room=String(data.get('room') ?? '')
          if (!('times' in latest) || !latest.times.rooms[minute]?.includes(room)) {
            setRefresh(v=>v+1); chooseTime(null); setError('That time or room has changed. Please choose again.'); return
          }
          const result=await submitContactForm({slug:'shearkarma',name:String(data.get('name')??''),email:String(data.get('email')??''),
            company:String(data.get('company')??''),phone:'',optIn:false,
            message:['Session request with '+person.name,day+' · '+clock(minute)+' – '+clock(minute+minutes)+' Pacific',
              'Preferred room: '+room,'Please confirm service, room and time.'].join('\n')})
          if (!result.ok) { setError(result.error); return }
          setSent('Request sent for '+person.name+' on '+dayName(day)+' at '+clock(minute)+'. Please wait for confirmation before coming in.')
        } catch { setError('We could not verify delivery. Check with the Collective before sending again.') }
        finally { setSending(false) }
      }}>
        <div className={css.summary}><Portrait person={person}/>
          <div><strong>{person.name} · {dayName(day)}</strong>
          <p>{clock(minute)} – {clock(minute+minutes)} Pacific</p></div>
        </div>
        <label>Preferred room<Select name="room">{times.rooms[minute].map(room=><option key={room}>{room}</option>)}</Select></label>
        <div className={panel.split}>
          <label>Your name<Input name="name" autoComplete="name" required maxLength={100}/></label>
          <label>Email<Input name="email" autoComplete="email" type="email" required maxLength={254}/></label>
        </div>
        <Input type="hidden" name="company" autoComplete="off"/>
        <p>This sends a request. Your practitioner will confirm the service, room, price and time. No payment or hold is made here.</p>
        <button type="submit" className={panel.primary}>{sending?'Sending…':'Request this session'}</button>
      </form>}
      {error && <p role="alert">{error}</p>}
      {sent && <p className={panel.notice} role="status">{sent}</p>}
    </fieldset>
  </section>
}
