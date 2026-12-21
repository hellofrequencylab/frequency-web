'use client'

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { Check, ChevronLeft, ChevronRight } from 'lucide-react'
import { LookInside, PracticeMark, Sheet } from './collective-details'
import { formatDateWeekday, formatWeekday } from '@/lib/format-date'
import { Avatar } from '@/components/ui/avatar'
import { Input } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import { practiceAction } from '@/lib/sites/collective-week-actions'
import { choicesAt, practices, type Practitioner, type PracticeDay } from '@/lib/sites/collective-week'
import { clock, money, roomPath, shiftDay, zone } from '@/lib/sites/room-model'
import css from './collective-appointments.module.css'

function Portrait({ person }: { person: Practitioner }) {
  const [broken, setBroken] = useState(false)
  const focus = person.photo.includes('1797369182409-2ocp.jpg') ? 'left center' : undefined
  return <span className={css.face} aria-hidden="true" onErrorCapture={() => setBroken(true)}>
    <Avatar name={person.name} src={broken ? null : person.photo} focus={focus} size="xl" />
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
const dayName = (d:string) => formatDateWeekday(d+'T12:00Z','UTC')
const calendarMonth = new Intl.DateTimeFormat('en-US',{month:'long',year:'numeric',timeZone:'UTC'})

export function CollectiveAppointments({ roster, origin, children, home = false }: {
  roster: Practitioner[]; origin: string; children?: ReactNode; home?: boolean
}) {
  const [sessions, showSessions] = useState(!children)
  if (!roster.length) return children ?? null
  return <div id="appointments" className={css.shell} data-home={home || undefined}>
    {children && <div className={css.switcher} role="group" aria-label="Booking type">
      <button type="button" aria-pressed={!sessions} onClick={() => showSessions(false)}>Rent a room</button>
      <button type="button" aria-pressed={sessions} onClick={() => showSessions(true)}>Book a session</button>
    </div>}
    {sessions ? <Appointments roster={roster} origin={origin} home={home}/> : children}
  </div>
}

function Appointments({ roster, origin, home }: { roster: Practitioner[]; origin: string; home: boolean }) {
  const [today, first] = useSyncExternalStore(subscribeClock,currentDates,()=>'|').split('|')
  const [picked, chooseDay] = useState('')
  const [week, setWeek] = useState(0)
  const [kind, setKind] = useState(0)
  const [minutes, setMinutes] = useState(60)
  const [minute, chooseTime] = useState<number | null>(null)
  const [who, setWho] = useState('')
  const [profile, showProfile] = useState<Practitioner>()
  const [dialog, open] = useState<'preview' | 'request' | null>(null)
  const [loaded, setLoaded] = useState<{ id: string; data?: PracticeDay; error?: string }>()
  const review = useRef<HTMLDivElement>(null)
  const [refresh, setRefresh] = useState(0)
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState('')
  const [error, setError] = useState('')
  const day = picked && picked >= today ? picked : first
  const last = today ? shiftDay(today,90) : ''
  const dates = today ? Array.from({length:7},(_,i)=>shiftDay(today,week*7+i)) : []
  const practice = practices[kind]
  const id = [day,minutes,kind,refresh].join(':')
  const visit = loaded?.id === id ? loaded.data : undefined
  const team = roster.filter(p=>visit?.keys.includes(p.key))
  const filter = team.some(p=>p.key===who) ? who : ''
  const times = Object.keys(visit?.starts ?? {}).map(Number).filter(t=>choicesAt(visit,t,filter).length)
  const choice = choicesAt(visit,minute,filter)[0]
  const person = team.find(p=>p.key===choice?.key)
  const price = visit?.cents ? money(visit.cents) : 'To be confirmed'
  const when = minute===null ? '' : dayName(day)+' · '+clock(minute)+' – '+clock(minute+minutes)+' PT'
  const month = day ? calendarMonth.format(new Date(day+'T12:00Z')) : ''

  const chosen = !!choice && !!person
  useEffect(() => {
    // Keep the review in the flow so it can't cover time slots or portraits.
    if (chosen) review.current?.scrollIntoView?.({ block:'nearest', behavior:'instant' })
  },[chosen,minute])

  function reset(){ chooseTime(null); setSent(''); setError(''); open(null) }
  function selectPractice(n:number){ reset(); setWho(''); setKind(n); setMinutes(60) }
  function prefer(key:string){
    if(!choicesAt(visit,minute,key).length) chooseTime(null)
    setWho(key); setError(''); setSent(''); showProfile(undefined)
  }
  function changeWeek(n:number){
    const start = shiftDay(today,n*7)
    const date = n===0 ? first : shiftDay(start,new Date(start+'T12:00Z').getUTCDay()===0?1:0)
    reset(); setWeek(n); chooseDay(date)
  }
  useEffect(()=>{
    if (!day) return
    let gone=false
    practiceAction({op:'day',kind,day,minutes}).then(res=>{
      if(!gone) setLoaded('visit' in res ? {id,data:res.visit} : {id,error:'error' in res ? res.error : 'Please try again.'})
    }).catch(()=>{if(!gone)setLoaded({id,error:'Could not check times. Please try again.'})})
    return ()=>{gone=true}
  },[kind,day,minutes,id])

  return <section className={css.booking} aria-label="Practitioner appointments">
    <div className={css.layout}>
      <div className={css.intro}>
        <span className={css.kicker}>{home ? 'One to one' : 'Healing Collective · Carlsbad'}</span>
        <h2>Book a <em>session.</em></h2>
        {home && <p className={css.welcome}>Choose a practice and a time that suits you. We’ll be in touch to confirm your visit.</p>}
        <div className={css.practices} role="group" aria-label="Practice">
          {practices.map((p,i)=><button type="button" key={p.name} aria-pressed={i===kind} onClick={()=>selectPractice(i)}>
            <PracticeMark index={i}/>{p.name}{kind===i&&<Check size={17} aria-hidden="true"/>}
          </button>)}
        </div>
        <div className={css.selects}>
          <label className={css.mobile}>Practice
            <Select value={kind} onChange={e=>selectPractice(Number(e.target.value))}>
              {practices.map((p,i)=><option key={p.name} value={i}>{p.name}</option>)}
            </Select>
          </label>
          <label>Duration
            <Select value={minutes} onChange={e=>{reset();setMinutes(Number(e.target.value))}}>
              {practice.durations.map(n=><option key={n} value={n}>{n} min</option>)}
            </Select>
          </label>
        </div>
        {(!home || !!visit?.cents) && <div className={css.hint}>
          {visit?.cents ? <strong>{price} · {minutes} min</strong> : null}
          {!home && <p>We’ll match your practitioner with the right room.</p>}
        </div>}
      </div>
      <div className={css.calendar} aria-busy={loaded?.id!==id}>
        <div className={css.line}>
          <div><h3>{month || 'Choose a day'}</h3><small>Pacific time</small></div>
          <div className={css.arrows}>
            <button type="button" className={css.round} disabled={!week} onClick={()=>changeWeek(week-1)} aria-label="Previous week"><ChevronLeft size={19}/></button>
            <button type="button" className={css.round} disabled={!today||week>=12} onClick={()=>changeWeek(week+1)} aria-label="Next week"><ChevronRight size={19}/></button>
          </div>
        </div>
        <div className={css.dates} role="group" aria-label="Session date">
          {dates.map(d=>{
            const sunday = new Date(d+'T12:00Z').getUTCDay()===0
            return <button key={d} type="button" aria-pressed={day===d} disabled={sunday||d>last}
              aria-label={dayName(d)+(sunday?' closed':'')} onClick={()=>{reset();chooseDay(d)}}>
              <small>{formatWeekday(d+'T12:00Z','UTC')}</small><span>{Number(d.slice(-2))}</span>
            </button>
          })}
        </div>
        <div role="status" className={css.status}>
          {loaded?.id!==id ? 'Checking times…' : loaded.error ? <>{loaded.error} <button type="button" className={css.textBtn} onClick={()=>setRefresh(r=>r+1)}>Retry</button></> :
            !times.length ? 'No matching times. Try another day, practitioner or duration.' : null}
        </div>
        {['Morning','Afternoon'].map((label,i)=>{
          const part=times.filter(t=>i?t>=720:t<720)
          return part.length ? <div key={label} role="group" aria-label={label}>
            <h4>{label}</h4>
            <div className={css.slots}>{part.map(t=><button key={t} type="button" aria-pressed={minute===t}
              onClick={()=>{reset();chooseTime(t)}}>{clock(t)}</button>)}</div>
          </div> : null
        })}
        {!!team.length&&<div className={css.team}>
          <div className={css.line}>
            <h4>{team.length === 1 ? 'Your practitioner' : 'Practitioners'}</h4>
            {team.length>1&&<button type="button" className={css.textBtn} aria-pressed={!filter} onClick={()=>prefer('')}>Any available</button>}
          </div>
          <div className={css.rows}>
            {team.map(p=><div key={p.key} className={css.row}>
              <button type="button" aria-label={'View profile for '+p.name} aria-haspopup="dialog" onClick={()=>showProfile(p)}><Portrait person={p}/></button>
              <button type="button" aria-pressed={filter===p.key} onClick={()=>prefer(filter===p.key?'':p.key)}>{p.name}</button>
            </div>)}
          </div>
          <small>{team.length === 1 ? 'Tap the photo for a profile.' : 'Tap a photo for a profile. Choose a name to filter times.'}</small>
        </div>}
      </div>
    </div>
    {profile&&<Sheet title={profile.name} close={()=>showProfile(undefined)}>
      <div className={css.summary}><Portrait person={profile}/><strong>{profile.role}</strong></div>
      {profile.bio&&<p>{profile.bio}</p>}
      <button className={css.solid} type="button" onClick={()=>prefer(profile.key)}>See times with {profile.name}</button>
    </Sheet>}
    {choice&&person&&minute!==null&&<>
      <div className={css.review} ref={review}>
        <div aria-live="polite">
          <strong>{practice.name} with {person.name}</strong>{visit?.cents ? <span> · {price}</span> : null}
          <div>{when}</div>
          <LookInside name={choice.room} compact/>
        </div>
        <div className={css.actions}>
          <button type="button" className={css.outline} aria-haspopup="dialog" onClick={()=>open('preview')}>Preview checkout</button>
          <button type="button" className={css.solid} aria-haspopup="dialog" onClick={()=>open('request')}>Request session</button>
        </div>
      </div>
      {dialog&&<Sheet title={dialog==='preview'?'Checkout preview':'Request session'} close={()=>{if(!sending)open(null)}}>
        <div className={css.summary}><Portrait person={person}/><div><strong>{practice.name} · {minutes} min</strong><p>with {person.name}</p></div></div>
        <div>{when}<br/>{choice.room} · Carlsbad</div>
        <div className={css.price}><span>Session price</span><strong>{price}</strong></div>
        {dialog==='preview'?<>
          <p>Preview only. No payment will be taken and no time will be reserved.</p>
          <button type="button" className={css.solid} onClick={()=>open(null)}>Back to session</button>
        </>:<form className={css.send} onSubmit={async e=>{
          e.preventDefault()
          if(sending)return
          const data=new FormData(e.currentTarget)
          setSending(true);setError('')
          try {
            const result=await practiceAction({op:'request',kind,day,minutes,minute,key:person.key,room:choice.room,
              name:data.get('name'),email:data.get('email'),company:data.get('company')})
            if('sent' in result){
              reset();setSent('Request sent for '+person.name+' on '+when+'. Wait for confirmation before coming in.')
            }else if('error' in result && result.error.includes('session changed')){
              reset();setError(result.error);setRefresh(r=>r+1)
            }else setError('error' in result?result.error:'Please try again.')
          } catch {setError('Delivery is uncertain. Check with the Collective before sending again.')}
          finally {setSending(false)}
        }}>
          <label>Your name<Input name="name" autoComplete="name" required maxLength={100}/></label>
          <label>Email<Input name="email" type="email" required autoComplete="email" maxLength={254}/></label>
          <Input name="company" type="hidden" autoComplete="off"/>
          <p>The Collective will confirm your time, room and price. Sending a request doesn’t hold a spot or take payment.</p>
          {error&&<p role="alert">{error}</p>}
          <button type="submit" className={css.solid} disabled={sending}>{sending?'Sending…':'Send request'}</button>
        </form>}
      </Sheet>}
    </>}
    {error&&!dialog&&<p className={css.notice} role="alert">{error}</p>}
    {sent&&<p className={css.notice} role="status">{sent}</p>}
    {!home && <div className={css.foot}><a href={origin+roomPath+'?view=practice'}>Manage my practitioner hours ↗</a></div>}
  </section>
}
