'use client'

import { useState } from 'react'
import { Input } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import { dateTime, type PersonalCalendar, type Schedule } from '@/lib/sites/room-model'
import type { ChangeRoom } from './room-panel'
import css from './room-panel.module.css'

const days = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday']
const minute = (t: FormDataEntryValue | null) => Number(String(t).slice(0,2))*60+Number(String(t).slice(3,5))
const clock = (n: number) => String(Math.floor(n/60)%24).padStart(2,'0')+':'+String(n%60).padStart(2,'0')
type Props = { page: string; schedule: Schedule; personal: PersonalCalendar; change: ChangeRoom; ready: boolean; notice: string }

export function PractitionerCalendar({ page, schedule, personal, change, ready, notice }: Props) {
  const { hours, away, sessions, revision, services, practitioners } = personal
  const [service, setService] = useState('')
  const selected = services?.find(s => s.id===service)
  const [provider, setProvider] = useState('google')
  const [validation, setValidation] = useState('')
  const status = notice && <p>{notice}</p>
  return <section className={css.manage} id="practitioner-calendar">
    {page === 'schedule' && <>
    <h2 className={css.sectionTitle}>My sessions</h2>
    {!sessions.length && <p>No upcoming sessions.</p>}
    {sessions.map(s => <article className={css.line} key={s.id}>
      <div><strong>{s.name || 'Session'} · {s.room}</strong>
        <p>{dateTime(s.a)} – {dateTime(s.b)} Pacific</p>
        <small>{s.people.join(' · ')}</small></div>
      <span>{s.status==='confirmed'?'Confirmed':'Pending'}</span>
    </article>)}
    </>}
    {page === 'hours' && <>
    <details open>
      <summary>My working hours</summary>
      <p>Set your weekly hours in Pacific time. Sessions need an open room and everyone on the session team. Blank days stay closed.</p>
      <form key={revision} onSubmit={async e=>{
        e.preventDefault()
        const data=new FormData(e.currentTarget)
        const week=days.map((_,i)=>{
          const a=data.get('start'+i), b=data.get('end'+i)
          if (!a && !b) return null
          return [a ? minute(a) : -1,b ? minute(b) || 1440 : -1]
        })
        if (week.some(t=>t && (t[0]<0 || t[1]<=t[0]))) {
          setValidation('Enter both times for each working day. Midnight closes the day.')
          return
        }
        setValidation('')
        await change({ op:'hours', revision, hours:week }, 'Working hours updated.')
      }}>
        {days.map((d,i)=><div className={css.line} key={d}>
          <strong>{d}</strong>
          <div className={css.split}>
            <label>From<Input type="time" name={'start'+i} aria-label={d+' start'} defaultValue={hours?.[i]?clock(hours[i]![0]):''}/></label>
            <label>Until<Input type="time" name={'end'+i} aria-label={d+' end'} defaultValue={hours?.[i]?clock(hours[i]![1]):''}/></label>
          </div>
        </div>)}
        {validation && <p role="alert">{validation}</p>}
        <button className={css.primary} disabled={!ready}>Save my hours</button>
      </form>{status}
    </details>
    {revision>0 && <details>
      <summary>My time away</summary>
      <p>Block a day or part of a day. This keeps your other Frequency sessions protected across Spaces.</p>
      <form className={css.split} onSubmit={async e=>{
        e.preventDefault()
        const data=new FormData(e.currentTarget)
        await change({op:'away',revision,day:data.get('day'),minute:minute(data.get('from')),end:minute(data.get('to'))||1440},'Time blocked.')
      }}>
        <label>Date<Input name="day" type="date" required min={schedule.today} defaultValue={schedule.day}/></label>
        <label>From<Input name="from" type="time" required defaultValue="00:00"/></label>
        <label>Until<Input name="to" type="time" required defaultValue="00:00"/></label>
        <button disabled={!ready}>Block time</button>
      </form>
      {away.map(t=><div className={css.line} key={t.a}>
        <span>{dateTime(t.a)} – {dateTime(t.b)}</span>
        <button disabled={!ready} onClick={()=>change({op:'return',revision,...t},'Time reopened.')}>Reopen</button>
      </div>)}{status}
    </details>}
    </>}
    {page === 'connections' && <details open>
      <summary>Connect personal calendars</summary>
      <p>Import busy time from a read-only calendar link. Frequency checks each connected feed hourly. A failed or stale feed pauses new sessions.</p>
      {personal.feeds?.map(f=><div key={f.provider} className={css.line}>
        <span>{f.provider} · {f.failed ? 'Sync paused' : 'Checked '+dateTime(f.checked)}</span>
        <button disabled={!ready} onClick={()=>change({op:'feed',provider:f.provider,address:null},'Calendar disconnected.')}>Disconnect</button>
      </div>)}
      <form onSubmit={async e=>{
        e.preventDefault()
        const form=e.currentTarget
        const data=new FormData(form)
        if (await change({op:'feed',provider,address:data.get('address')},'Calendar connected.')) form.reset()
      }}>
        <label>Calendar<Select value={provider} onChange={e=>setProvider(e.target.value)}>
          <option value="google">Google Calendar</option>
          <option value="apple">Apple Calendar · iCloud</option>
          <option value="outlook">Outlook</option>
        </Select></label>
        <p>{provider==='google'?'Use the iCal link for a calendar you control. Treat the link like a password.':
          provider==='apple'?'iCloud share links are public. Only use a separate busy-only calendar. Never publish a personal or client calendar.':
          'Use the published ICS link with availability-only permissions. Anyone with the link may see the published data.'}</p>
        <label>Read-only calendar link<Input key={provider} type="password" name="address" autoComplete="off" required maxLength={4096}/></label>
        <small>Frequency stores the encrypted link and busy times. Connecting again replaces this provider’s previous feed.</small>
        <button disabled={!ready}>Connect calendar</button>
      </form>{status}
    </details>}
    {page === 'services' && services && practitioners && <details open>
      <summary>Rooms and practitioners</summary>
      <p>Set service-specific booking hours in Frequency first. Clients pick an available room from the rooms you approve. An empty room list pauses the service. General hours do not apply.</p>
      <label>Frequency service<Select value={service} onChange={e=>setService(e.target.value)}>
        <option value="">Select a service</option>
        {services.map(s=><option key={s.id} value={s.id}>{s.name}{s.rooms===null?' · Unlinked':s.rooms.length?'':' · Paused'}</option>)}
      </Select></label>
      {selected && <form key={selected.id} onSubmit={async e=>{
        e.preventDefault()
        const data=new FormData(e.currentTarget)
        if (!data.getAll('people').length) { setValidation('Select at least one practitioner.'); return }
        setValidation('')
        await change({op:'assign',service,mode:data.get('mode'),people:data.getAll('people'),rooms:data.getAll('rooms')},'Session settings saved.')
      }}>
        <label>Who needs to be free?<Select name="mode" defaultValue={selected.mode??'turns'}>
          <option value="turns">One available practitioner</option>
          <option value="together">Everyone listed</option>
        </Select></label>
        <fieldset><legend>Practitioners</legend>
          {!practitioners.length && <p>Add a practitioner using their Frequency handle under Member pricing, or assign a service host in Frequency.</p>}
          {practitioners.map(p=><label key={p.id}><Input type="checkbox" name="people" value={p.id} defaultChecked={selected.people.includes(p.id)}/>
            {p.name}{p.ready?'':' · Hours needed'}</label>)}
        </fieldset>
        <fieldset><legend>Compatible rooms</legend>
          {schedule.rooms.filter(r=>r.mode==='review').map(r=><label key={r.id}>
            <Input type="checkbox" name="rooms" value={r.id} defaultChecked={selected.rooms?.includes(r.id)??false}/>
            {r.name}{r.hours?.some(Boolean)?'':' · Hours needed'}</label>)}
        </fieldset>
        {validation && <p role="alert">{validation}</p>}
        <button className={css.primary} disabled={!ready || !practitioners.length}>Save service settings</button>
      </form>}{status}
    </details>}
  </section>
}
