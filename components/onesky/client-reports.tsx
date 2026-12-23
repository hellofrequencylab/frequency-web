'use client'

import { useCallback, useEffect, useRef, useState, type ComponentType, type FormEvent } from 'react'
import type { OneskyReading } from '@/lib/onesky/reading'
import { validateSession, type ClientBirth, type ClientResult } from '@/lib/onesky/client-report'
import { Input } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import { ReportEditor } from './report-editor'

export type CityProps = { value: ClientBirth['place']; change: (value: ClientBirth['place'])=>void }
const empty: ClientBirth = { date:'', time:'', place:null, precision:'exact', permission:false }
// How often an open report asks the server whether this person may still prepare reports here.
export const RECHECK_MS = 30_000

export function ClientReports({ calculate, City, offline=false, allowed }: {
  calculate: (input: ClientBirth) => Promise<ClientResult>
  City: ComponentType<CityProps>
  offline?: boolean
  allowed?: () => Promise<boolean>
}) {
  const [input,set] = useState(empty)
  const [reading,show] = useState<OneskyReading | null>(null)
  const [busy,wait] = useState(false)
  const [error,fail] = useState('')
  const [ended,end] = useState(false)
  const request = useRef(0)
  const clear = useCallback(() => {
    ++request.current
    show(null)
    set(empty)
    wait(false)
    fail('')
  }, [])
  // The report lives only in this component. Leaving the page drops it, so Back cannot bring it back.
  useEffect(() => {
    window.addEventListener('pagehide', clear)
    return () => window.removeEventListener('pagehide', clear)
  }, [clear])
  // A role can end while a report is on screen. Ask again on a timer, on return to the tab and before printing.
  // A failed request keeps the session, so a dropped connection does not erase unsaved notes.
  const open = reading !== null
  useEffect(() => {
    if (!open || !allowed) return
    let live = true
    const check = () => { allowed().then(ok => { if (live && !ok) { clear(); end(true) } }, () => {}) }
    const seen = () => { if (document.visibilityState === 'visible') check() }
    const timer = setInterval(check, RECHECK_MS)
    window.addEventListener('focus', check)
    window.addEventListener('beforeprint', check)
    document.addEventListener('visibilitychange', seen)
    return () => {
      live = false
      clearInterval(timer)
      window.removeEventListener('focus', check)
      window.removeEventListener('beforeprint', check)
      document.removeEventListener('visibilitychange', seen)
    }
  }, [open, allowed, clear])
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const invalid = validateSession(input)
    if (invalid) { fail(invalid); return }
    const id = ++request.current
    fail('')
    end(false)
    wait(true)
    try {
      const result = await calculate(input)
      if (id !== request.current) return
      if ('error' in result) fail(result.error)
      else {
        show(result.reading)
        set(empty)
      }
    } catch {
      if (id === request.current) fail('Could not prepare this reading. Check the details and try again.')
    } finally {
      if (id === request.current) wait(false)
    }
  }
  return <section className="os-client" aria-label="OneSky client reports">
    <div className="os-bar"><strong>{reading ? 'Report preview' : 'New client report'}</strong>
      <button type="button" onClick={() => { clear(); end(false) }}>Clear session</button>
    </div>
    {ended && <p role="alert">Your access to reports for this Space has ended. This session was cleared.</p>}
    {reading ? <ReportEditor reading={reading}/> : <form className="os-form" onSubmit={submit} autoComplete="off">
      <p>{offline ? 'This preview calculates in your browser.' : 'Frequency calculates this chart on the server.'} No client record is saved. Clear the session before working with another person.</p>
      <label className="os-check">
        <input type="checkbox" checked={input.permission} disabled={busy} onChange={e=>e.target.checked ? set({...empty,permission:true}) : clear()}/>
        I have permission to use this person’s birth details and prepare their report.
      </label>
      {input.permission && <fieldset disabled={busy}>
        <div className="os-fields">
          <label>Birth date<Input type="date" required min="1900-01-01" max="2025-12-31" value={input.date} onChange={e=>set({...input,date:e.target.value})}/></label>
          <label>Birth time<Select value={input.precision} onChange={e=>{
            const precision = e.target.value as ClientBirth['precision']
            set({...input,precision,...(precision==='unknown' ? {time:'',place:null} : {})})
          }}>
            <option value="exact">Exact</option><option value="about">Approximate</option><option value="unknown">Unknown · date only</option>
          </Select></label>
          {input.precision!=='unknown' && <>
            <label>Local time<Input type="time" required value={input.time} onChange={e=>set({...input,time:e.target.value})}/></label>
            <City value={input.place} change={place=>set(prev=>({...prev,place}))}/>
          </>}
        </div>
        {input.precision==='unknown'&&<p>Without a birth time, the report omits rising sign, houses and Human Design.</p>}
        {error && <p role="alert">{error}</p>}
        <button type="submit" className="os-main">{busy?'Calculating…':'Prepare report'}</button>
      </fieldset>}
    </form>}
  </section>
}
