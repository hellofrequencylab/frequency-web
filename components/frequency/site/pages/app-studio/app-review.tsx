'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, ChevronDown } from 'lucide-react'
import type { AppNotes } from '@/app/(marketing)/build/apps/app-notes'
import { PRODUCTS, appIds, appSlug } from '@/lib/apps/products'
import { estimates, summarize, waveNames, type Wave } from './app-estimates'
import { hasOverview } from './app-overviews'
import { reviews, stages, type Stage } from './app-audit'
import { AppIcon } from './app-icon'
import { Input } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import './app-review.css'

const ids = appIds.filter(hasOverview)
const groups = Object.keys(stages) as Stage[]

export function AppReview({notes}: {notes:AppNotes}) {
  const [query, search] = useState('')
  const [filter, select] = useState<Stage|'All'>('All')
  const [expand, toggle] = useState(false)
  const [wave, chooseWave] = useState('All')
  const [sort, sortBy] = useState('wave')
  const ref = useRef<HTMLElement>(null)
  useEffect(()=>{
    ref.current?.focus({preventScroll:true})
    ref.current?.scrollIntoView?.({block:'start'})
  },[])
  const results = ids.filter(id=> {
    const item = reviews[id]
    const estimate = estimates[id]
    return (wave==='All'||estimate.wave===wave) && (filter==='All'||item.stage===filter) &&
      [PRODUCTS[id][0],item.member,item.admin,item.adminRoute,item.memberRoute,item.second,item.check,estimate.work,estimate.needs,notes[id].evidence].join(' ').toLowerCase().includes(query.trim().toLowerCase())
  }).sort((a,b)=>{
    const x=estimates[a], y=estimates[b]
    if(sort==='lift') return (y.lift[0]+y.lift[1])-(x.lift[0]+x.lift[1])
    if(sort==='coverage') return x.percent-y.percent
    if(sort==='name') return PRODUCTS[a][0].localeCompare(PRODUCTS[b][0])
    return x.wave.localeCompare(y.wave)
  })
  const total=summarize(results)
  function download(){
    const data=[
      ['App','Status','Wave','Developed %','Remaining %','Build low','Build high','QA low','QA high','Total low','Total high','What works','Remaining work','Acceptance check','Dependencies','User route','Management route','Related route'],
      ...results.map(id=>{
        const spec=estimates[id], r=reviews[id]
        return [PRODUCTS[id][0],stages[r.stage],waveNames[spec.wave],spec.percent,100-spec.percent,...spec.build,...spec.test,...spec.lift,notes[id].evidence,spec.work,r.check,spec.needs,r.memberRoute,r.adminRoute,r.second]
      }),
    ]
    const csv=data.map(row=>row.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\r\n')
    const a=document.createElement('a')
    const url=URL.createObjectURL(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}))
    a.href=url
    a.download='Frequency-App-Audit.csv'
    a.click()
    setTimeout(()=>URL.revokeObjectURL(url),5000)
  }
  return <article className="apps-library ar-review" tabIndex={-1} ref={ref}>
    <nav className="al-bar" aria-label="Review navigation"><a href="#"><ArrowLeft/> App library</a><span>21 Dec 2026</span></nav>
    <h1>Release review</h1>
    <p>Open an app for working features, user and admin screens, and what it will take to ship. Estimates update as you filter.</p>
    <div className="ar-totals" aria-live="polite">
      <span><strong>{total.mean===null?'—':total.mean+'%'}</strong>Average scope built</span>
      <span><strong>{total.build.join('–')}</strong>Development days</span>
      <span><strong>{total.test.join('–')}</strong>Verification days</span>
      <span><strong>{total.lift.join('–')}</strong>Total app days</span>
    </div>
    <div className="ar-filter" role="group" aria-label="Release status">
      <button type="button" onClick={()=>select('All')} aria-pressed={filter==='All'}>All {ids.length}</button>
      {groups.map(key=><button type="button" key={key} onClick={()=>select(key)} aria-pressed={filter===key}>
        {stages[key]} · {ids.filter(id=>reviews[id].stage===key).length}
      </button>)}
    </div>
    <aside>One day means one engineer working for a day. Allow another 20–38 days once for shared test accounts, billing, delivery and performance. The full estimate includes Market on hold. No app has final release approval.</aside>
    <div className="ar-tools">
      <Input variant="seamless" type="search" aria-label="Find a workflow" placeholder="Search apps, routes or checks" value={query} onChange={e=>search(e.target.value)}/>
      <Select variant="seamless" aria-label="Delivery wave" value={wave} onChange={e=>chooseWave(e.target.value)}>
        <option value="All">All waves</option>
        {Object.keys(waveNames).map(key=><option key={key} value={key}>{key==='Hold'?'On hold':key+' · '+waveNames[key as Wave]}</option>)}
      </Select>
      <Select variant="seamless" aria-label="Sort review" value={sort} onChange={e=>sortBy(e.target.value)}>
        <option value="wave">By wave</option>
        <option value="lift">Largest lift</option>
        <option value="coverage">Least developed</option>
        <option value="name">A to Z</option>
      </Select>
      <button type="button" onClick={download} disabled={!results.length}>Export CSV</button>
      <button type="button" onClick={()=>toggle(!expand)}>{expand?'Close all':'Open all'}</button>
    </div>
    <span role="status">{results.length} {results.length===1?'app':'apps'}</span>
    {results.length===0 && <button type="button" className="ar-reset" onClick={()=>{search('');select('All');chooseWave('All')}}>Clear filters</button>}
    {results.map(id=>{
      const {stage,member,memberRoute,admin,adminRoute,second,check,checks,files}=reviews[id]
      const spec=estimates[id]
      return <details key={id+String(expand)} open={expand} data-group={PRODUCTS[id][1]}>
        <summary><AppIcon id={id}/><strong>{PRODUCTS[id][0]}</strong><small>{stages[stage]}</small><span><b>{spec.percent}%</b> built</span><em>{spec.lift.join('–')} days</em><ChevronDown aria-hidden="true"/></summary>
        <div className="ar-inner">
          <section><h2>{100-spec.percent}% remaining · {spec.wave==='Hold'?'On hold':'Wave '+spec.wave}</h2><p>{spec.work}</p></section>
          <section><h2>Proposed effort</h2><p>{spec.build.join('–')} days to build and fix issues, plus {spec.test.join('–')} days to verify and retest.</p><p>Depends on {spec.needs}.</p></section>
          <section><h2>User</h2><p>{member}</p><code>{memberRoute}</code></section>
          <section><h2>Management</h2><p>{admin}</p><code>{adminRoute}</code></section>
          {second && <div className="ar-wide">Related screen <code>{second}</code></div>}
          <section><h2>Evidence · {checks} checks in {files} files</h2><p>{notes[id].evidence}</p></section>
          <section><h2>Before release</h2><p>{check}</p></section>
          <div className="ar-wide ar-marks">{['User','Admin','Connections','Recovery'].map((name,i)=><span key={name}>{name} {spec.rubric[i]}/5</span>)}</div>
          <div className="ar-wide ar-paths">
            <a href={'#about/'+appSlug(id)}>App page <ArrowRight/></a>
          </div>
        </div>
      </details>
    })}
    <aside className="ar-method">We scored four areas equally from 0 (missing) to 5 (implemented). Each point adds 5%. Scores estimate scope, not time or release readiness. The baseline run passed 1,936 selected checks across 239 files. Per-app test counts overlap. Routes are source references and require the appropriate permissions.</aside>
  </article>
}
