'use client'

import { useState } from 'react'
import { Checkbox } from '@/components/ui/checkbox'
import { Input, Textarea } from '@/components/ui/field'
import { Bodygraph } from '@/components/team/bodygraph'
import { BirthWheel } from '@/components/team/birth-wheel'
import type { OneskyReading } from '@/lib/onesky/reading'
import { reportForPerson, reportSystems, type ReportSystem } from '@/lib/onesky/client-report'
import './report.css'

function download(text: string) {
  const a = document.createElement('a')
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }))
  a.href = url
  a.download = 'OneSky-report.txt'
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1500)
}

export function ReportEditor({ reading, personal=false, active=true }: { reading: OneskyReading; personal?: boolean; active?: boolean }) {
  const [selected, select] = useState<ReportSystem[]>(() => reportSystems.filter(s=>s!=='Human Design'||!!reading.hd))
  const [label, setLabel] = useState('')
  const [notes, setNotes] = useState('')
  if (!active) return null
  const result = reportForPerson(reading, selected, label, notes, personal)
  return <div className="os-reports">
    <aside className="os-controls">
      <h2 className="font-display text-lead text-text">Build a report</h2>
      <label>Prepared for
        <Input type="text" autoComplete="off" maxLength={80} value={label} placeholder="Optional name or initials" onChange={e=>setLabel(e.target.value)} />
      </label>
      <fieldset><legend>Include in the report</legend>
        {reportSystems.map(system=><Checkbox key={system} wrapperClassName="os-check" label={system}
          disabled={system==='Human Design'&&!reading.hd} checked={selected.includes(system)}
          onChange={e=>select(e.target.checked ? [...selected, system] : selected.filter(s=>s!==system))} />)}
      </fieldset>
      {!reading.hd && <p>Human Design requires a birth time and place.</p>}
      <label>{personal ? 'My notes' : 'Session notes'}
        <Textarea autoComplete="off" rows={4} maxLength={3000} placeholder="Optional, included in the report" value={notes} onChange={e=>setNotes(e.target.value)}/>
      </label>
      <p>Birth date, time and city are omitted. The chart itself can still reveal a birth period. Keep the file private.</p>
      <button type="button" className="os-main" disabled={!result} onClick={()=>window.print()}>Print or save PDF</button>
      <button type="button" disabled={!result} onClick={()=>result && download(result.text)}>Download text</button>
    </aside>
    {result ? <article className="os-paper" aria-label="Report preview">
      <p className="os-kicker">Frequency · {personal ? 'Personal' : 'Client'} report</p>
      <h2>{result.heading}</h2>
      <p>{result.timing}</p>
      <p>Symbolic interpretations for reflection.</p>
      {result.themes.length>0 && <section><h3>Shared themes</h3>{result.themes.map(t=><p key={t}>{t}</p>)}</section>}
      {result.sections.map(({title,lines})=><section key={title}>
        <h3>{title}</h3>
        {title==='Astrology' && reading.wheel && <div className={reading.timed ? undefined : 'os-date-only'}><BirthWheel art={reading.wheel} name={label||'Chart'} /></div>}
        {title==='Human Design' && reading.body && <Bodygraph art={reading.body} name={label||'Chart'} />}
        {lines.map((line,i)=>line.startsWith('### ') ? <h4 key={i}>{line.slice(4)}</h4>
          : <p className="os-line" key={i}>{line.replace(/^- /,'')}</p>)}
      </section>)}
      {result.notes && <section><h3>{result.notesTitle}</h3><p className="os-notes">{result.notes}</p></section>}
    </article> : <p role="status">Choose one or more systems to prepare a report.</p>}
  </div>
}
