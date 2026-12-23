'use client'

import Link from 'next/link'
import { useState, useTransition } from 'react'
import { ArrowRight, FlaskConical } from 'lucide-react'
import { amountText, exportPlan, measures, quote, type Plan } from '@/lib/apps/plan-preview'
import { type Request, type Runner, type ServerResult } from '@/lib/apps/plan-rehearsal'
import { Select } from '@/components/ui/select'

const messages={
  limit:'At the limit. Existing items stay in place. Reduce usage or change the plan to add more.',
  changed:'This plan changed in another tab. The latest values are shown. Try again.',
  invalid:'This selection is unavailable. Choose a valid paid plan.',
  expired:'This test period has ended. Start a new test to continue.',
}
const fmt=(v:number)=>v.toLocaleString('en-US')

// A draft can have different UI locks or a different order of selection
// without changing the quote. Never resume a different allocation.
function samePlan(a:Plan,b:Plan){
  if(a.annual!==b.annual || a.mode!==b.mode || a.selected.length!==b.selected.length ||
    !a.selected.every(id=>b.selected.includes(id)))return false
  return a.mode==='space'
    ? a.price===b.price && a.parts.every((n,i)=>n===b.parts[i])
    : a.standalone.length===b.standalone.length && a.standalone.every(id=>b.standalone.includes(id))
}
export function PlanTest({run,plan,embedded,initialTrial}:{embedded?:boolean;run:Runner;plan:Plan;initialTrial?:ServerResult}){
  const [result,setResult]=useState<ServerResult|null>(()=>
    initialTrial?.state.plan && samePlan(initialTrial.state.plan,plan) ? initialTrial : null)
  const [message,tell]=useState('')
  const [selected,select]=useState('codes')
  const [busy,start]=useTransition()
  const summary=result?.summary
  const state=result?.state
  const rows=measures.filter(m=>summary&&Object.hasOwn(summary.limits,m.key))
  const key=rows.find(r=>r.key===selected)?.key??rows[0]?.key
  const current=key?state?.used[key]??0:0
  const limit=key&&summary?summary.limits[key]:0
  const update=(command?:Request)=>start(async()=>{
    try{
      const latest=command?null:await run({type:'read'})
      const next=command?await run(command):latest&&await run({
        type:'apply',revision:latest.state.revision,file:exportPlan(plan),
      })
      if(!next){tell('Sign in as the local Sample Studio owner to test this plan.');return}
      setResult(next)
      tell(next.issue?messages[next.issue]:command?.type==='reset'?'Test cleared.':'')
    }catch{tell('The test could not reach localhost. Try again.')}
  })
  if(!quote(plan).monthly)return null
  const revision=state?.revision??0
  return <section className="pc-trial" aria-label="Sample Studio plan test" aria-busy={busy}>
    {!summary||!state||summary.expired?<div>
      {summary?.expired&&<strong>Test period ended. Available items are preserved.</strong>}
      <button disabled={busy} type="button" className="pc-outline" onClick={()=>update()}>
        <FlaskConical/>{busy?'Checking plan…':summary?.expired?'Start a new test':'Try this plan in Sample Studio'}
      </button>
      {summary?.expired && <button type="button" className="pc-text" disabled={busy} onClick={()=>update({type:'reset',revision})}>Clear test</button>}
      <small>Local simulation only. No changes to your account or billing.</small>
    </div>:<>
      <div className="pc-line"><strong>Sample Studio · Test month {state.month}</strong>
        <button className="pc-text" disabled={busy} onClick={()=>update({type:'reset',revision})}>Clear test</button></div>
      <small>{summary.title} · ${fmt(summary.total)} {summary.interval===12?'per year':'per month'} · {state.endsAt?'Ends':'Renews'} at month {state.endsAt??summary.renewAt}</small>
      {key&&<div className="pc-usage-test">
        <label>Check a limit
          <Select variant="seamless" value={key} onChange={e=>select(e.target.value)}>
            {rows.map(row=><option key={row.key} value={row.key}>{row.label}</option>)}
          </Select>
        </label>
        <div className="pc-line"><b>{Number.isFinite(limit)?fmt(current)+' of '+fmt(limit):fmt(current)} used</b>
          <span>{!Number.isFinite(limit)?amountText(limit):current>limit?fmt(current-limit)+' over limit':fmt(limit-current)+' left'}</span></div>
        {key==='codes' && result?.savedCodes!==undefined && <small>{result.savedCodes} saved in QR Studio. The buttons below only change simulated usage.</small>}
        {Number.isFinite(limit)&&<progress value={Math.min(current,limit)} max={limit} aria-label="Simulated usage"/>}
        <div className="pc-row">
          <button className="pc-outline" disabled={busy||current<=(key==='codes'?result?.savedCodes??0:0)} onClick={()=>update({type:'release',revision,key})}>Remove one</button>
          <button className="pc-outline" disabled={busy} onClick={()=>update({type:'use',revision,key})}>Add one</button>
          {Number.isFinite(limit)&&<button className="pc-text" disabled={busy||current>=limit} onClick={()=>update({type:'fill',revision,key})}>Fill to limit</button>}
        </div>
      </div>}
      <div className="pc-line">
        <button className="pc-text" disabled={busy} onClick={()=>update({type:state.endsAt?'resume':'cancel',revision})}>
          {state.endsAt?'Keep renewal':'Stop at renewal'}
        </button>
        <button className="pc-text" disabled={busy} onClick={()=>update({type:'next',revision})}>Next month <ArrowRight/></button>
      </div>
      <small>Simulated usage stays with Sample Studio when you change the mix. Monthly counters reset each month. The test clears on server restart.</small>
      {embedded ? <a className="pc-text" href="#space-apps">See Sample Studio apps <ArrowRight/></a> :
        <Link className="pc-text" prefetch={false} href="/apps?space=sample-studio">See Sample Studio apps <ArrowRight/></Link>}
    </>}
    <div role="status">{message}</div>
  </section>
}
