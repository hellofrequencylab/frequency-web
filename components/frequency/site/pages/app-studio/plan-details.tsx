'use client'

import { PlanTest } from './plan-test'
import type { Runner, ServerResult } from '@/lib/apps/plan-rehearsal'
import Link from 'next/link'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowRight, BookOpen, CalendarClock, Check, ChevronDown, Contact,
  Download, Info, Mail, PanelsTopLeft, Plus, QrCode,
  School, Search, ShoppingBag, UsersRound, X, type LucideIcon,
} from 'lucide-react'
import {
  amountText, buckets, businessPrice, businessTop, collectivePrice, direct, exportPlan, findFit, limits, measures, expansions, partnerSpaces, quote,
  shareText, standaloneLimits, type Plan,
} from '@/lib/apps/plan-preview'
import { ANNUAL_MONTHS_FREE } from '@/lib/billing/pricing-keys'
import { FEBRUARY_METER_LIMITS } from '@/lib/pricing/meter-limits'
import { notOnSale, previewAnnual, previewNetwork } from '@/lib/apps/preview-copy'
import { allBuiltIns, PRODUCTS, PRODUCT_GROUPS, appIds, appSlug, inGroup } from '@/lib/apps/products'
import { rankedApps } from './ranked-apps'
import { hasOverview, stories } from './app-overviews'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/field'
import { Select } from '@/components/ui/select'

export const number=(n:number)=>n.toLocaleString('en-US')
export const cash=(n:number)=>'$'+number(n)
export const equivalent=(n:number)=>(n*10/12).toLocaleString('en-US',{style:'currency',currency:'USD'})
export const periodCost=(n:number,annual:boolean)=>cash(n*(annual?10:1))

/** What every Space on this plan has besides the nine sold limits. */
function AllowanceNote({plan}:{plan:Plan}) {
  if(plan.mode==='solo')return <p className="text-body-sm text-muted">{notOnSale}. This is an estimate.</p>
  const tier=quote(plan).collective?'collective':'business'
  const has=(key:string)=>amountText(FEBRUARY_METER_LIMITS[key][tier]??Infinity)
  return <p className="text-body-sm text-muted">Every {quote(plan).title} Space also includes {has('space_checkin_stations')} check-in stations, {standaloneLimits.rooms} bookable rooms or staff, {has('space_team')} seats and Vera.</p>
}

const explain:Record<string,[LucideIcon,string]>={
  codes:[QrCode,'Printed codes keep working even when you change their destinations.'],
  redirects:[CalendarClock,'Choose a time for a code to point somewhere new.'],
  contacts:[Contact,'Keep customer profiles and follow-up notes in your contact list.'],
  circles:[UsersRound,'These are active groups managed by your Space. Anyone can start a personal Circle.'],
  funnels:[PanelsTopLeft,'Guide visitors from a landing page to a booking or sign-up.'],
  journeys:[BookOpen,'Publish learning paths for your community. Drafts do not count.'],
  cohorts:[School,'One Run is one group going through a Program together.'],
  rewards:[ShoppingBag,'Reward repeat customers with different offers.'],
  notices:[Mail,'Let regulars know when they earn a reward.'],
}
const highlights:Record<string,string[]>={
  Balanced:['contacts','codes','circles','journeys'],
  Studio:['contacts','circles','funnels','notices'],
  'Event host':['codes','circles','contacts','notices'],
  Agency:['contacts','funnels','codes','redirects'],
  Educator:['journeys','cohorts','circles','contacts'],
}

export function UsagePanel({plan,mix}:{plan:Plan;mix:string}){
  const flat=quote(plan).collective
  const [filter,setFilter]=useState(flat?'all':'top')
  const [compare,setCompare]=useState(false)
  const [help,setHelp]=useState('')
  const cap=limits(plan)
  const max=limits({...plan,price:businessTop})
  const featured=highlights[mix]??plan.parts.map((v,i)=>({v,i})).sort((a,b)=>b.v-a.v)
    .slice(0,4).map(({i})=>buckets[i].meters[0][0])
  const rows=filter==='top'?featured.map(k=>measures.find(m=>m.key===k)!):
    measures.filter(m=>filter==='all'||m.index===Number(filter))
  return <section className="pc-usage" aria-label="Included usage">
    <div className="pc-line">
      <h2>What is included</h2>
      <div className="pc-row">
        <Checkbox wrapperClassName="pc-check" checked={compare} onChange={e=>setCompare(e.target.checked)} label={<>Compare to Business at {periodCost(businessPrice,plan.annual)}{plan.annual?'/yr':'/mo'}</>}/>
        <Select variant="seamless" aria-label="Which limits to show" value={filter} onChange={e=>{setFilter(e.target.value);setHelp('')}}>
          {!flat&&<option value="top">Highlights</option>}<option value="all">All {measures.length} limits</option>
          {buckets.map((g,i)=><option key={g.title} value={i}>{g.title}</option>)}
        </Select>
      </div>
    </div>
    <div className="pc-stats">
      {rows.map(({key,label,min})=>{
        const [Icon,text]=explain[key]
        return <div key={key} className="pc-stat">
          <div><span><Icon/></span><strong>{amountText(cap[key])}</strong></div>
          <button aria-expanded={help===key} onClick={()=>setHelp(help===key?'':key)}>{label}<Info/></button>
          {!flat&&<div className="pc-fill" aria-hidden="true"><i style={{width:100*cap[key]/max[key]+'%'}}/></div>}
          {compare&&<small>Base {amountText(min)}{Number.isFinite(cap[key])&&<> · +{number(cap[key]-min)}</>}</small>}
          {help===key&&<p className="pc-tip">{text}</p>}
        </div>
      })}
    </div>
    {!flat&&<p>Bars compare your limits with the same mix at {periodCost(businessTop,plan.annual)}{plan.annual?'/yr':'/mo'}.</p>}
    <AllowanceNote plan={plan}/>
  </section>
}

function Dialog({title,children,close}:{title:string;children:ReactNode;close:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    const node=dialog.current!
    node.showModal()
    return ()=>node.close()
  },[])
  return <dialog className="pc-dialog" ref={dialog} aria-labelledby="pc-dialog-title" onCancel={close}
    onClick={e=>{if(e.target===e.currentTarget)close()}}>
    <div>
      <div className="pc-line"><h2 id="pc-dialog-title">{title}</h2><button aria-label="Close" className="pc-step" onClick={close}><X/></button></div>
      {children}
    </div>
  </dialog>
}

export function PriceFinder({plan,apply,close}:{plan:Plan;apply:(plan:Plan)=>void;close:()=>void}){
  const [needs,setNeeds]=useState([{key:'contacts',value:'12000'}])
  const [collective,setCollective]=useState(plan.price===collectivePrice)
  const [adjust,setAdjust]=useState(false)
  const result=findFit(plan,needs.map(n=>({key:n.key,amount:Number(n.value)})),collective,adjust)
  const current=quote(plan)
  const next=result&&quote(result)
  const smaller=next?measures.filter(m=>current.capacity[m.key]>next.capacity[m.key]):[]
  const term=plan.annual?' upfront':'/mo'
  return <Dialog title="Find my price" close={close}>
    <p>Choose up to three minimums. We’ll find the lowest price that covers them.</p>
    {needs.map((n,i)=><div className="pc-need" key={i}>
      <Select variant="seamless" aria-label={'Limit '+(i+1)} value={n.key} onChange={e=>setNeeds(needs.map((entry,k)=>k===i?{...entry,key:e.target.value}:entry))}>
        {measures.map(m=><option key={m.key} value={m.key} disabled={n.key!==m.key&&needs.some(x=>x.key===m.key)}>{m.label}</option>)}
      </Select>
      <Input variant="seamless" type="number" min={1} step={1} max={100000000} aria-label={'Minimum '+(i+1)} value={n.value}
        onChange={e=>setNeeds(needs.map((entry,k)=>k===i?{...entry,value:e.target.value}:entry))}/>
      {needs.length>1&&<button aria-label={'Remove requirement '+(i+1)} onClick={()=>setNeeds(needs.filter((_,k)=>k!==i))}><X/></button>}
    </div>)}
    {needs.length<3&&<button className="pc-text" onClick={()=>setNeeds([...needs,{key:measures.find(m=>!needs.some(x=>x.key===m.key))!.key,value:''}])}><Plus/>Add a requirement</button>}
    <Checkbox wrapperClassName="pc-check" checked={collective} onChange={e=>setCollective(e.target.checked)} label={'I want to partner with other Spaces, up to '+partnerSpaces}/>
    <Checkbox wrapperClassName="pc-check" checked={adjust} onChange={e=>setAdjust(e.target.checked)} label="Allow changes to unlocked shares"/>
    <div className="pc-recommend">
      {result&&next?<>
        <div className="pc-line" aria-live="polite"><span>{next.title} Space</span><strong>{periodCost(next.base,plan.annual)}{term}</strong></div>
        {next.collective&&!collective&&<p>Only Collective covers this. It also lets you partner with up to {partnerSpaces} other Spaces.</p>}
        {next.addOns>0&&<p>{cash(next.invoice)}{term} including your business add-ons.</p>}
        {measures.filter(m=>needs.some(n=>n.key===m.key)).map(m=><div key={m.key} className="pc-line">{m.label}<b>{amountText(next.capacity[m.key])}</b></div>)}
        {!next.collective&&result.parts.some((v,i)=>v!==plan.parts[i])&&<p>New shares · {buckets.map((g,i)=>g.title+' '+shareText(result.parts[i])).join(' · ')}</p>}
        {smaller.length>0&&<><h3>Limits that decrease</h3>{smaller.map(m=><div key={m.key} className="pc-line">{m.label}<span>{amountText(current.capacity[m.key])} → {amountText(next.capacity[m.key])}</span></div>)}</>}
      </>:<p role="status">{needs.some(n=>+n.value<1||!Number.isSafeInteger(+n.value))?'Enter a whole number above zero for each minimum.':'No plan covers this. '+previewNetwork}</p>}
    </div>
    <div className="pc-line"><button className="pc-text" onClick={close}>Cancel</button>
      <button className="pc-primary" disabled={!result} onClick={()=>{if(result)apply(result)}}>Use this plan<Check/></button>
    </div>
  </Dialog>
}

function download(text:string,extension:string){
  const a=document.createElement('a')
  const url=URL.createObjectURL(new Blob([text],{type:extension==='json'?'application/json':'text/csv;charset=utf-8'}))
  a.download='Frequency-plan.'+extension
  a.href=url
  a.click()
  setTimeout(()=>URL.revokeObjectURL(url),2000)
}
/** The step after an estimate: a link, and one line on what happens there. */
export interface PlanStart {href:string;label:string;note:string}

export function ReviewPlan({plan,close,start,testPlanAction,embedded,initialTrial}:{embedded?:boolean;start?:PlanStart;plan:Plan;close:()=>void;testPlanAction?:Runner;initialTrial?:ServerResult}){
  const q=quote(plan)
  const rows=measures.filter(m=>m.key in q.capacity)
  const breakdown:[string,number][] = plan.mode==='space'?[[q.title+' Space',q.base]]:
    plan.standalone.map(k=>[PRODUCTS[k][0],direct[k]])
  for(const key of plan.selected)breakdown.push([PRODUCTS[key][0],expansions[key]])
  const term=plan.annual?' upfront':'/mo'
  const csv=['App group,Allowance,Included',...rows.map(m=>[buckets[m.index].title,m.label,Number.isFinite(q.capacity[m.key])?q.capacity[m.key]:'Unlimited'].join(','))].join('\r\n')
  return <Dialog title="Review your plan" close={close}>
    <div className="pc-recommend">
      {breakdown.length===0&&<p>Free membership · no paid apps selected</p>}
      {breakdown.map(([title,price])=><div className="pc-line" key={title}>{title}<b>{periodCost(price,plan.annual)}{term}</b></div>)}
      <div className="pc-line"><h3>Estimated total</h3><strong>{cash(q.invoice)}{term}</strong></div>
      <p>{plan.annual?'One payment covers 12 months. '+equivalent(q.monthly)+'/mo equivalent.':'Twelve monthly payments total '+cash(q.monthly*12)+'.'}</p>
      {q.monthly>0&&<p>{previewAnnual} {cash(q.monthly*10)} upfront saves {cash(q.monthly*ANNUAL_MONTHS_FREE)}.</p>}
    </div>
    <AllowanceNote plan={plan}/>
    {rows.length>0&&<details><summary><ChevronDown/>What is included</summary>
      {rows.map(m=><div className="pc-line pc-limit" key={m.key}>{m.label}<b>{amountText(q.capacity[m.key])}</b></div>)}
    </details>}
    {testPlanAction&&<PlanTest initialTrial={initialTrial} embedded={embedded} plan={plan} run={testPlanAction}/>}
    <p>{start?'This is an estimate. Taxes, card processing, domains and hardware are extra. '+start.note:'Preview only. No payment will be taken. Taxes, processing, domains and hardware are excluded.'}</p>
    <div className="pc-line">
      <button className="pc-text" onClick={close}>Back to plan</button>
      {rows.length>0&&<button className="pc-outline" onClick={()=>download(csv,'csv')}><Download/>Usage CSV</button>}
      <button className={start?'pc-outline':'pc-primary'} onClick={()=>download(exportPlan(plan),'json')}><Download/>Save plan</button>
      {start&&<Link className="pc-primary" href={start.href} prefetch={false}>{start.label}<ArrowRight/></Link>}
    </div>
  </Dialog>
}

type Destination = 'addons'|'app-usage'|'standalone'
export function AppDirectory({jump,libraryHref}:{libraryHref?:string;jump:(dest:Destination,id:string)=>void}){
  const [filter,setFilter]=useState('All')
  const [search,setSearch]=useState('')
  const ids=rankedApps(search,appIds.filter(hasOverview).filter(k=>filter==='All'||inGroup(k,filter)))
  return <section id="app-catalog" className="pc-directory">
    <div className="pc-line">
      <h2>App catalog <small role="status">{ids.length} of {appIds.length}</small></h2>
      <label><Search/><Input variant="seamless" type="search" value={search} onChange={e=>setSearch(e.target.value)} aria-label="Search apps" placeholder="Search apps"/></label>
    </div>
    <div className="pc-filters" role="group" aria-label="App categories">{['All',...PRODUCT_GROUPS].map(label=><button key={label} aria-pressed={filter===label} onClick={()=>setFilter(label)}>{label}</button>)}</div>
    <div className="pc-cards">
      {ids.map(k=>{
        const title=PRODUCTS[k][0]
        const story=stories[k]
        const bucket=buckets.find(g=>g.apps.includes(k))
        const directPrice=direct[k as keyof typeof direct]
        const extra=expansions[k as keyof typeof expansions]
        return <details key={k}>
          <summary><span><small>{story.tag}</small>{title}</span><Plus/></summary>
          <p>{story.does}</p>
          {k==='chart'&&<p>Read one chart today. Comparing two charts is planned.</p>}
          <p>{story.access}</p>
          {allBuiltIns.some(t=>t.hosts.includes(k))&&<p>Built in · {allBuiltIns.filter(t=>t.hosts.includes(k)).map(t=>t.label).join(' · ')}</p>}
          {directPrice?<a href="#standalone" onClick={e=>{e.preventDefault();jump('standalone',k)}}>{cash(directPrice)}/mo on its own · {notOnSale} <ArrowRight/></a>:
            extra?<a href="#addons" onClick={e=>{e.preventDefault();jump('addons',k)}}>{cash(extra)}/mo for expanded use · {notOnSale} <ArrowRight/></a>:
            bucket&&<a href="#app-usage" onClick={e=>{e.preventDefault();jump('app-usage',k)}}>{bucket.title} limits <ArrowRight/></a>}
          {libraryHref && <a className="pc-about" href={libraryHref.replace(/#$/, '')+'#about/'+appSlug(k)}>Explore {title}<ArrowRight aria-hidden/></a>}
        </details>
      })}
    </div>
    {!ids.length&&<p role="status">No matches in this category. <button className="pc-link" onClick={()=>{setFilter('All');setSearch('')}}>Show all apps</button></p>}
    <p><Link href="/tools">Find a tool by task</Link></p>
    <p>How much you can use depends on your plan.</p>
  </section>
}
