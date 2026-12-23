'use client'

import Link from 'next/link'
import type { Runner, ServerResult } from '@/lib/apps/plan-rehearsal'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import {
  ArrowRight, BriefcaseBusiness, Calculator, ChevronDown, CircleHelp,
  FileUp, LockKeyhole, Minus, Moon, Network, Plus, RotateCcw, Sun, UnlockKeyhole,
} from 'lucide-react'
import {
  OldPlanError, adjustable, amountText, buckets, businessPrice, businessTop, collectivePrice, direct, expansions, exportPlan, importPlan,
  limits, partnerSpaces, planStorageKey, presets, quote, shareRange, shareText, shift, standaloneLimits, startPlan, type Plan,
} from '@/lib/apps/plan-preview'
import { ANNUAL_MONTHS_FREE, catalogItem } from '@/lib/billing/pricing-keys'
import { previewAnnual, previewNetwork, notOnSale } from '@/lib/apps/preview-copy'
import { PRODUCTS, appIds } from '@/lib/apps/products'
import { AppDirectory, PriceFinder, ReviewPlan, UsagePanel, cash, equivalent, periodCost, type PlanStart } from './plan-details'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import './plan-builder.css'

const stops = [businessPrice, (businessPrice + businessTop) / 2, businessTop]
const extras = Object.keys(expansions) as Array<keyof typeof expansions>
const solos = Object.keys(direct) as Array<keyof typeof direct>
const dimensions = {
  qr: standaloneLimits.codes + ' active codes', events: standaloneLimits.stations + ' check-in stations',
  book: standaloneLimits.rooms + ' bookable rooms or staff',
}
const reach = (n: number) => (Math.min(n, businessTop) - businessPrice) / (businessTop - businessPrice)
const pos = (n: number) => reach(n) * 100 + '%'
const domainPrice = cash(catalogItem('addon_custom_domain').month.listCents / 100)
// Room for extra sharing: at least two groups stay unlocked.
const lockable = buckets.length - 2
const toggle = <T,>(values: T[], key: T) => values.includes(key) ? values.filter(v => v !== key) : [...values, key]

// Keep the waveform in the SVG coordinate system, including when the slider changes width.
function Ribbon({ price }: { price: number }) {
  const id = useId()
  return <svg className="pc-wave" viewBox="0 -29 720 231" preserveAspectRatio="none" fill="none" aria-hidden="true">
    <defs><linearGradient id={id}>
      <stop stopColor="var(--pc-lilac)" stopOpacity="0" /><stop offset=".2" stopColor="var(--pc-lilac)" />
      <stop offset=".52" stopColor="var(--pc-aqua)" /><stop offset=".84" stopColor="var(--pc-pink)" />
      <stop offset="1" stopColor="var(--pc-pink)" stopOpacity="0" />
    </linearGradient></defs>
    <g stroke={'url(#' + id + ')'}>
      {Array.from({length:36}, (_,i) => {
        const t=i/35, a=40+reach(price)*38+t*10, h=82+Math.sin(t*3)*8
        const curve = ['M-10',h+42*t,'C 120',138-t*109,145,64-a*1.15+2.55*a*t,245,83+Math.sin(t*2)*12,
          'S 372',109+a*1.68-a*3.94*t,465,94-28*t,'S 624',-22+196*t,735,83-48*t]
        return <path key={i} opacity={(.23+.61*Math.sin(Math.PI*(i+1)/37)**2).toFixed(4)}
          d={curve.map(v=>typeof v==='number'?v.toFixed(3):v).join(' ')} />
      })}
    </g>
  </svg>
}

type Control = { plan: Plan; change: (value: Plan) => void }

function BudgetInput({ plan, change }: Control) {
  const [draft,setDraft] = useState<string|null>(null)
  function finish(raw:string) {
    const n=Number(raw)
    if (raw && Number.isFinite(n)) change({...plan,price:Math.min(businessTop, Math.max(businessPrice,Math.round(n)))})
    setDraft(null)
  }
  return <span className="pc-budget">$<Input variant="seamless" aria-label="Monthly Space budget in dollars" type="number"
    value={draft ?? plan.price} min={businessPrice} max={businessTop} step={1} inputMode="numeric"
    style={{width:(draft ?? String(plan.price)).length>2?'3.12ch':'2.14ch'}}
    onChange={e=>{
      const raw=e.target.value, n=Number(raw)
      setDraft(raw)
      if (Number.isInteger(n) && n>=businessPrice && n<=businessTop) change({...plan,price:n})
    }}
    onFocus={e=>e.currentTarget.select()} onBlur={e=>finish(e.target.value)}
    onKeyDown={e=>{ if(e.key==='Enter')e.currentTarget.blur() }}
  /></span>
}

function PriceRail({plan,change}:Control) {
  const {price,annual}=plan
  function step(by:number) { change({...plan,price:price+by}) }
  return <div className="pc-rail-line">
    <button className="pc-step" disabled={price===businessPrice} onClick={()=>step(-1)}
      aria-label={annual?'Decrease annual price by ten dollars':'Decrease monthly price by one dollar'}><Minus /></button>
    <div className="pb-rail">
      <div className="pc-track" aria-hidden="true"><div style={{width:pos(price)}} /></div>
      <div className="pb-markers" role="group" aria-label="Yearly prices by the month, paid upfront">
        {stops.map(n=><span key={n} style={{left:pos(n)}}>
          <button className={price===n?'is-budget':undefined} aria-pressed={annual&&price===n}
            aria-label={'Yearly, '+equivalent(n)+' per month. Pay '+cash(n*10)+' upfront for a year instead of '+cash(n)+' monthly.'}
            title={cash(n*10)+' upfront for 12 months · Save '+cash(n*2)+' a year'}
            onClick={()=>change({...plan,annual:true,price:n})}>
            <b>Yearly</b> {equivalent(n)}<small>/mo</small>
          </button>
        </span>)}
      </div>
      <Input variant="seamless" type="range" aria-label={annual?'Yearly Space budget':'Monthly Space budget'}
        aria-valuetext={annual?cash(10*price)+' upfront for a year, '+equivalent(price)+' per month':cash(price)+' per month'}
        min={businessPrice} max={businessTop} step={1} value={price}
        onChange={e=>change({...plan,price:e.target.valueAsNumber})}/>
      <div className="pc-stops">
        {stops.map(n=><button key={n} style={{left:pos(n)}} aria-label={'Pay '+cash(n)+' monthly'}
          aria-pressed={!annual&&price===n} onClick={()=>change({...plan,annual:false,price:n})}>
          {cash(n)}<small>/mo</small>
        </button>)}
      </div>
    </div>
    <button className="pc-step" disabled={price===businessTop} onClick={()=>step(1)}
      aria-label={annual?'Increase annual price by ten dollars':'Increase monthly price by one dollar'}><Plus /></button>
  </div>
}

function Groups({plan,change}:Control) {
  const {parts,held}=plan
  const capacity=limits(plan)
  const base=!adjustable(plan)
  return <details className="pc-disclose" id="app-usage">
    <summary><ChevronDown/>Share the extra usage between {buckets.length} groups <small>Same price</small></summary>
    <p>{base?'Every group has its starting limit. Raise your budget to divide extra usage between them.':
      'Give one group more and the others get less. Lock a share to keep it fixed. At least two groups stay unlocked.'}</p>
    <div className="pb-groups">
      {buckets.map(({title,meters,apps},i)=>{
        const locked=held.includes(i)
        const {min,max}=shareRange(plan,i)
        return <section key={title} id={'usage-'+i}>
          <div className="pc-line"><h3>{title}</h3>
            <span className="pc-row"><strong>{base?'Base':shareText(parts[i])}</strong>
              <button className="pc-lock" aria-label={'Lock '+title+' share'} aria-pressed={locked}
                disabled={base||(!locked&&held.length>=lockable)}
                onClick={()=>change({...plan,held:toggle(held,i)})}>{locked?<LockKeyhole/>:<UnlockKeyhole/>}</button></span>
          </div>
          <p>{apps.map(id=>id==='loyal'?'Check-in & Loyalty':PRODUCTS[id][0]).join(' · ')}</p>
          <Input variant="seamless" type="range" min={min} max={Math.max(min+1,max)} value={parts[i]}
            disabled={locked||base||min>=max} aria-label={title+' extra usage'} aria-valuetext={shareText(parts[i])}
            onChange={e=>change(shift(plan,i,e.target.valueAsNumber))}/>
          {meters.map(([key,label])=><div className="pc-line pc-limit" key={key}>{label}<b>{amountText(capacity[key])}</b></div>)}
        </section>
      })}
    </div>
  </details>
}

function AppChoices({plan,change,solo=false}: Control & {solo?:boolean}) {
  const {annual,standalone,selected}=plan
  return <div className="pc-options">
    {(solo?solos:extras).map(key=>{
      const one=key as keyof typeof direct
      const extra=key as keyof typeof expansions
      const active=solo?standalone.includes(one):selected.includes(extra)
      const price=solo?direct[one]:expansions[extra]
      return <Checkbox key={key} wrapperClassName={solo?'pc-choice':'pc-choice pb-extra'}
        id={'choice-'+key} checked={active} aria-label={PRODUCTS[key][0]}
        onChange={()=>change(solo?{...plan,standalone:toggle(standalone,one)}:{...plan,selected:toggle(selected,extra)})}
        label={<>
          <span><strong>{PRODUCTS[key][0]}</strong><small>{solo?dimensions[one]:key==='maps'?'Up to 24 saved maps and 16 versions of each.':'Prepare reports for clients who give permission. Free in every Space until this goes on sale.'}</small></span>
          <b>{periodCost(price,annual)}{annual?'/yr':'/mo'}{solo&&<small>{notOnSale}</small>}</b>
        </>}/>
    })}
  </div>
}

export function PlanBuilder({site=false,lead,start,libraryHref,testPlanAction,initialTrial}:{site?:boolean;/** Said right under the title, such as when these prices start. */lead?:ReactNode;/** Where a visitor goes with the plan they built. */start?:PlanStart;libraryHref?:string;testPlanAction?:Runner;initialTrial?:ServerResult}) {
  const [plan,setPlan]=useState(()=>initialTrial?.state.plan??startPlan())
  const [dialog,setDialog]=useState<'find'|'review'|null>(null)
  const [light,setLight]=useState(false)
  const [notice,setNotice]=useState('')
  const upload=useRef<HTMLInputElement>(null)
  const {annual,parts,price,mode}=plan
  const q=quote(plan)
  const solo=mode==='solo'
  const collective=q.collective
  // The Business budget to come back to after looking at Collective.
  const lastBudget=useRef(collective?businessTop:price)
  const mix=Object.entries(presets).find(([,arr])=>arr.every((v,i)=>v===parts[i]))?.[0]??'Custom'
  function change(value:Plan){
    setNotice('')
    if(value.price<=businessTop)lastBudget.current=value.price
    setPlan(value)
    if(site||testPlanAction){
      try { sessionStorage.setItem(planStorageKey,exportPlan(value)) }
      catch { /* File export is also available in private browsers. */ }
    }
  }
  useEffect(()=>{
    if(!site&&!testPlanAction)return
    const frame=requestAnimationFrame(()=>{
      try {
        const saved=sessionStorage.getItem(planStorageKey)
        if(!saved)return
        const kept=importPlan(saved)
        if(kept.price<=businessTop)lastBudget.current=kept.price
        setPlan(kept)
      } catch { /* Keep the default for old or invalid estimates. */ }
    })
    return ()=>cancelAnimationFrame(frame)
  },[site,testPlanAction])
  function jump(dest:'addons'|'app-usage'|'standalone'|'how-pricing-works',id=''){
    if(dest==='standalone'&&!solo)change({...plan,mode:'solo'})
    if(dest==='app-usage'&&(solo||collective))change({...plan,mode:'space',price:lastBudget.current})
    requestAnimationFrame(()=>{
      const section=document.getElementById(dest)
      if(!section)return
      const fold=section instanceof HTMLDetailsElement?section:section.querySelector('details')
      if(fold)fold.open=true
      const target=dest==='app-usage'
        ?document.getElementById('usage-'+buckets.findIndex(g=>g.apps.some(k=>k===id)))
        :document.getElementById('choice-'+id)
      const focus=target?.querySelector('input')??target??fold?.querySelector('summary')
      focus?.focus({preventScroll:true})
      ;(target?.closest('label')??target??section).scrollIntoView({block:'center'})
    })
  }
  const controls={plan,change}
  async function load(file:File){
    try {
      if(file.size>32768)throw Error('size')
      const imported=importPlan(await file.text())
      change(imported)
      setNotice('Plan loaded. Review the updated estimate below.')
    }catch(error){
      setNotice((error instanceof OldPlanError?error.message:'Choose a saved Frequency plan file under 32 KB.')+' Your current plan is unchanged.')
    }
  }
  return <article className={'fq-plans '+(site?'pc-site':'pc-build')} data-look={light?'light':'dark'} id="plans">
    <div className="pc-inner">
      <div className="pc-line pc-top">
        <div>
          {site?null:<Link href={libraryHref??'/build'}>← {libraryHref?'App library':'Build library'}</Link>}
          <h1 className="pb-title">{site?'Build your plan':'Plan builder'}</h1>
          <p>{solo?'One tool on its own, without a Space. '+notOnSale+'.':
            collective?'One flat price, for partnering with other Spaces.':'A Space that can sell. The more you use, the more you pay.'}</p>
          {lead}
        </div>
        <div className="pc-row">
          <div className="pc-switch" role="group" aria-label="Plan type">
            <button aria-pressed={!solo&&!collective} onClick={()=>change({...plan,mode:'space',price:lastBudget.current})}>Business</button>
            <button aria-pressed={collective} onClick={()=>change({...plan,mode:'space',price:collectivePrice})}>Collective</button>
            <button aria-pressed={solo} onClick={()=>change({...plan,mode:'solo',price:lastBudget.current})}>One app</button>
          </div>
          <button className="pc-step" aria-label={light?'Dark view':'Light view'} onClick={()=>setLight(!light)}>{light?<Moon/>:<Sun/>}</button>
        </div>
      </div>
      <section className="pc-panel" aria-label={solo?'One app':q.title+' plan'}>
        <div className="pc-intro">
          <div className="pc-prices">
            <b className="pc-name">{q.collective?<Network/>:<BriefcaseBusiness/>}{q.title}{q.addOns>0&&(annual||solo||collective)?' + extras':''}</b>
            <div className="pc-price">
              {!solo&&!annual&&!collective?<BudgetInput {...controls}/>:cash(q.invoice)}
              <span>{annual?'upfront':'/ month'}</span>
            </div>
            <p>{annual?equivalent(q.monthly)+' a month':'Yearly, '+equivalent(q.monthly)+' a month'} · <span className="pb-saving">Save {cash(ANNUAL_MONTHS_FREE*q.monthly)} a year</span></p>
            {q.addOns>0&&<p className="pc-split">{periodCost(q.base,annual)} {solo?'apps':'Space'} + {periodCost(q.addOns,annual)} extras{annual?'':' · '+cash(q.monthly)+'/mo total'}</p>}
          </div>
          <Ribbon price={solo?businessPrice:price}/>
          <div className="pb-terms">
            <div className="pc-switch" role="group" aria-label="Plan period">
              <button aria-pressed={!annual} onClick={()=>change({...plan,annual:false})}>Monthly</button>
              <button aria-pressed={annual} onClick={()=>change({...plan,annual:true})}>Yearly <b>{ANNUAL_MONTHS_FREE} months free</b></button>
            </div>
            <p>{annual?'One payment for 12 months':cash(q.monthly*10)+' upfront for a year'}</p>
            {!solo&&<button className="pc-outline" onClick={()=>setDialog('find')}><Calculator/>Find my price<ArrowRight/></button>}
          </div>
        </div>
        {solo?<div className="pc-standalone" id="standalone">
          <h2>Choose the apps you need</h2><p>{notOnSale}. These are the prices they will have. Business includes at least as much of each.</p>
          <AppChoices {...controls} solo/>
        </div>:collective?<>
          <div className="pb-partner">
            <h2>Choose Collective to partner</h2>
            <p>Partner with up to {partnerSpaces} other Spaces. Share one calendar and cross-list with each other. Every Space keeps its own members and payouts. Your own domain is included.</p>
          </div>
          <UsagePanel key="collective" plan={plan} mix=""/>
        </>:<>
          {q.addOns>0&&<p className="pc-rail-note">The slider shows Space prices before your business add-ons.</p>}
          <PriceRail {...controls}/>
          <div className="pc-line pc-base">
            <button className="pc-link" onClick={()=>change({...plan,price:collectivePrice})}>
              <Network/><span>Partnering with other Spaces?
              <small>Collective is {periodCost(collectivePrice,annual)}{annual?' upfront':' a month'}.</small></span><ArrowRight/>
            </button>
            <label className="pc-row">Usage mix
              <Select variant="seamless" value={mix} onChange={e=>change({...plan,held:[],parts:[...presets[e.target.value as keyof typeof presets]]})}>
                {mix==='Custom'&&<option disabled>Custom</option>}
                {Object.keys(presets).map(title=><option key={title}>{title}</option>)}
              </Select>
            </label>
          </div>
          {plan.held.length>0&&<p className="pc-lock-note">Choosing a preset releases your locks.</p>}
          <UsagePanel key="business" plan={plan} mix={mix}/>
          <Groups {...controls}/>
        </>}
        <details className="pc-disclose" id="addons">
          <summary><ChevronDown/>Business add-ons <small>{q.addOns?periodCost(q.addOns,annual)+(annual?'/yr':'/mo'):'Optional'}</small></summary>
          <p>Two extras you can add to any plan. Your own OneSky chart and reading are free.</p>
          <AppChoices {...controls}/>
        </details>
        <div className="pc-line pc-total">
          <output aria-live="polite">Estimated total <strong>{cash(q.invoice)} {annual?'upfront':'/ month'}</strong></output>
          <div className="pc-row">
            <button className="pc-text" onClick={()=>{change(startPlan());setNotice('Plan reset.')}}><RotateCcw/>Reset</button>
            <button className="pc-primary" onClick={()=>setDialog('review')}>Review plan<ArrowRight/></button>
          </div>
        </div>
      </section>
      {notice&&<p className="pc-notice" role="status">{notice}</p>}
      <div className="pc-foot pc-line">
        <span>{start?'This is an estimate. Nothing is charged here.':'Planning estimate only. Billing and access stay unchanged.'}</span>
        <div className="pc-row">
          <a href="#how-pricing-works" onClick={e=>{e.preventDefault();jump('how-pricing-works')}}><CircleHelp/>How pricing works</a>
          <button onClick={()=>upload.current?.click()}><FileUp/>Load plan</button>
          <input hidden ref={upload} type="file" accept=".json,application/json" aria-label="Load saved Frequency plan"
            onChange={e=>{const file=e.currentTarget.files?.[0];e.currentTarget.value='';if(file)void load(file)}}/>
          <a href="#app-catalog">Browse {appIds.length} apps<ArrowRight/></a>
        </div>
      </div>
      <div className="pc-info" id="how-pricing-works">
        <details><summary><ChevronDown/>How pricing works</summary>
          <p>Joining is free, and so is opening a Space. Business starts at {cash(businessPrice)} a month and goes to {cash(businessTop)}. Each dollar raises nine limits, and nothing else. Every tool is in every Business Space.</p>
          <p>Collective is {cash(collectivePrice)} a month. Choose it to partner with up to {partnerSpaces} other Spaces, not to get more usage. {previewNetwork}</p>
          <p>Your own domain is {domainPrice} a month on Business and included with Collective. Seats and Vera are included and never sold.</p>
          <p>{previewAnnual} You pay upfront. Limits marked “per month” reset each month. The others count what is active now. Tax and card processing are separate.</p>
        </details>
      </div>
      <AppDirectory jump={jump} libraryHref={libraryHref}/>
      {dialog==='find'&&<PriceFinder plan={plan} close={()=>setDialog(null)} apply={value=>{change(value);setDialog(null)}}/>}
      {dialog==='review'&&<ReviewPlan start={start} initialTrial={initialTrial} embedded={libraryHref==='#'} testPlanAction={testPlanAction} plan={plan} close={()=>setDialog(null)}/>}
    </div>
  </article>
}
