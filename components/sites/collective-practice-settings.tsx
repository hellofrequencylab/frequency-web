'use client'

import { useState, useEffect } from 'react'
import { Input } from '@/components/ui/field'
import { practiceAction } from '@/lib/sites/collective-week-actions'
import { Select } from '@/components/ui/select'
import { weekdays, practices, validWeek, businessHours, type Editors, type PracticeEditor } from '@/lib/sites/collective-week'
import { People } from './collective-appointments'
import panel from './room-panel.module.css'
import css from './collective-appointments.module.css'

const time = (v: number) => String(Math.floor(v/60)).padStart(2,'0') + ':' + String(v%60).padStart(2,'0')
const minutes = (v: string) => { const [h,m]=v.split(':'); return Number(h)*60+Number(m) }

export function PracticeSettings({ direct }: { direct: boolean }) {
  const [settings,setSettings] = useState<Editors>()
  const [picked,setPicked] = useState('')
  const [notice,setNotice] = useState('')
  const [busy,setBusy] = useState(false)
  const [reload,refresh] = useState(0)
  useEffect(()=>{
    let live=true
    practiceAction({op:'editors'}).then(r=>{
      if (!live) return
      if ('editors' in r) setSettings(r.editors)
      else setNotice('error' in r ? r.error : 'Could not load schedules.')
    }).catch(()=>{ if (live) setNotice('Try loading your schedule again.') })
    return ()=>{live=false}
  },[reload])
  if (!settings?.practices.length) return direct ? <section className={panel.wrap}>
    <h2>Practitioner hours</h2>
    <p role="status">{notice || (settings ? 'Ask a Collective manager to link your Frequency handle to your practitioner listing.' : 'Loading your schedule…')}</p>
  </section> : null
  const person=settings.practices.find(p=>p.key===picked)??settings.practices[0]
  async function save(patch:Record<string, unknown>) {
    if(busy) return
    setBusy(true); setNotice('')
    try {
      const r=await practiceAction({...patch,key:person.key})
      if('saved' in r) { setNotice('Saved for '+person.name+'.'); refresh(n=>n+1) }
      else setNotice('error' in r?r.error:'Please try again.')
    } catch { setNotice('Could not save. Try again.') }
    finally {setBusy(false)}
  }
  return <section id="practitioner-hours" className={panel.wrap}>
    <span className={panel.kicker}>Healing Collective · Pacific time</span>
    <h2>{settings.manager?'Practitioner schedules':'My working hours'}</h2>
    <p>Set the times clients can request a session. Existing appointments stay in place.</p>
    <fieldset disabled={busy} className={css.body}>
      <People roster={settings.practices} selected={person.key} pick={k=>{setPicked(k);setNotice('')}}/>
      {settings.manager && <details key={person.key+String(person.handle)}>
        <summary>{person.handle?'Connected to @'+person.handle:'Link '+person.name+' to Frequency'}</summary>
        <p>Verify the account with the practitioner first. Linking allows them to manage their hours and connect their own Space calendar.</p>
        {person.linked ? <form onSubmit={e=>{e.preventDefault();void save({op:'link',handle:'',previous:person.handle})}}>
          <label><Input type="checkbox" required/> Remove this practitioner’s access and disconnect calendar sync</label>
          <button type="submit">Unlink account</button>
        </form> : <form className={panel.split} onSubmit={e=>{
          e.preventDefault()
          void save({op:'link',handle:new FormData(e.currentTarget).get('handle'),previous:null})
        }}>
          <label>Frequency handle<Input name="handle" placeholder="@handle" autoComplete="off" required maxLength={90}/></label>
          <button type="submit">Link verified account</button>
        </form>}
      </details>}
      {settings.manager&&person.rules&&!!settings.rooms?.length&&<details key={'rooms-'+person.key+JSON.stringify(person.rules)}>
        <summary>Practice and room assignments</summary>
        <form className={css.body} onSubmit={e=>{
          e.preventDefault()
          const f=new FormData(e.currentTarget)
          const rules=practices.map((_,i)=>[f.get('main'+i), f.get('backup'+i)].filter(Boolean))
          if(practices.some((_,i)=>!f.get('main'+i)&&f.get('backup'+i))){
            setNotice('Choose a usual room before adding a backup.');return
          }
          void save({op:'rules',rules})
        }}>
          <p>The calendar uses the usual room first. Leave both rooms blank for a practice this person does not offer.</p>
          {practices.map((practice,i)=><div className={css.day} key={practice.name}>
            <strong>{practice.name}</strong>
            {['Usual room','Backup'].map((label,j)=><label key={label}>{label}
              <Select aria-label={practice.name+' '+label} name={(j?'backup':'main')+i} defaultValue={person.rules?.[i]?.[j]??''}>
                <option value="">{j?'None':'Not offered'}</option>
                {settings.rooms?.map(room=><option key={room} value={room}>{room}</option>)}
              </Select>
            </label>)}
          </div>)}
          <button className={panel.primary} type="submit">Save room assignments</button>
        </form>
      </details>}
      <Week key={person.key+JSON.stringify(person.hours)+String(person.mine)+String(person.sync)} person={person} save={save}/>
      {notice && <p className={panel.notice} role="status">{notice}</p>}
    </fieldset>
  </section>
}

function Week({person, save}:{person:PracticeEditor;save:(patch:Record<string,unknown>)=>Promise<void>}) {
  const [week,setWeek] = useState(person.hours)
  return <form className={css.body} onSubmit={e=>{
    e.preventDefault()
    const data=new FormData(e.currentTarget)
    void save({op:'week',hours:week,...(person.mine?{sync:data.has('sync')}:{})})
  }}>
    <div className={panel.line}><h3>{person.name}</h3>
      <button type="button" onClick={()=>setWeek(businessHours())}>Restore business hours</button>
    </div>
    {weekdays.slice(1).map((name,index)=>{
      const i=index+1
      const pair=week[i]
      return <div className={css.day} key={name}>
        <label><Input type="checkbox" checked={!!pair} onChange={e=>setWeek(week.map((p,j)=>i===j?(e.target.checked?[540,1080]:null):p))}/> {name}</label>
        {pair ? (['Start','End'] as const).map((label,k)=><label key={label}>{label}
          <Input type="time" aria-label={name+' '+label} min="09:00" max="18:00" required
            value={Number.isFinite(pair[k])?time(pair[k]):''} onChange={e=>{
              const updated:[number,number]=[...pair]
              updated[k]=minutes(e.target.value)
              setWeek(week.map((p,j)=>i===j?updated:p))
            }}/>
        </label>) : <small>Closed</small>}
      </div>
    })}
    <p>Sunday · Closed</p>
    {person.mine && <div>
      <label><Input type="checkbox" name="sync" defaultChecked={person.sync}/> Sync busy time from my Frequency Spaces</label>
      <p>Frequency checks the calendars of the other active Spaces you own when a client looks for a time. Events marked busy take priority over these hours. Details stay private.</p>
    </div>}
    {!validWeek(week) && <p role="alert">Choose a start and a later end between 9 am and 6 pm.</p>}
    <button className={panel.primary} disabled={!validWeek(week)} type="submit">Save weekly hours</button>
  </form>
}
