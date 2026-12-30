'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  ArrowUpDown,
  BriefcaseBusiness,
  ChevronRight,
  LayoutGrid,
  Layers,
  List,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react'
import type { AppNote, AppNotes } from '@/app/(marketing)/build/apps/app-notes'
import { appSlug as slug, toolSlug as toolHash, allBuiltIns, audience, builtIns, businessGroups, type BuiltIn, PRODUCTS, PRODUCT_GROUPS, appIds, productIds, isFeature, inGroup, appAliases, sharedApp, featureHomes, type RelayWorkspace, type ProductId, type ProductGroup } from '@/lib/apps/products'
import { amountText, direct, expansions } from '@/lib/apps/plan-preview'
import { AppIcon, icons } from './app-icon'
import { Illustration } from '../tools/illustration'
import { findOverview, hasOverview, overviewUrl, stories, type AppId, type Links } from './app-overviews'
import { Signal } from './signal'
import { estimates } from './app-estimates'
import { AppReview } from './app-review'
import { AppOverview } from './app-overview'
import { categoryTotal, compareApps, compareFeatures, goals, matches, relatedToGoal, scopes, sortLabels, type Sort } from './app-index'
import { Input } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import './apps-library.css'
import './app-index.css'
import './app-art.css'

type Props = { notes: AppNotes; links: Links }
const synonyms: Partial<Record<ProductId, string>> = {
  time: 'todo tasks schedule',
  maps: 'mind map flowchart diagrams brainstorm',
  chart: 'one sky astrology zodiac human design numerology',
  qr: 'links nfc vcard cards scan',
  book: 'room rentals appointments reservation',
  learn: 'course LMS e-learning',
  spot: 'link in bio',
  insight: 'analytics reach',
  web: 'website builder',
}
const legacySlugs = new Map<string, ProductId>([
  ['membership-cards','cards'], ['personal-qr-studio','cards'], ['personal-onesky','chart'],
  ['door-team','door'], ['shop','shop'], ['sites','web'],
  ['team-planner','time'], ['team-calendar','time'], ['calendar-projects','time'], ['introductions','match'],
])
const relayPaths = { messages: 'frequency-relay', sales: 'frequency-relay/sales-flow' } as const
export function relayWorkspace(anchor: string): RelayWorkspace | undefined {
  if (anchor === 'sales' || anchor === 'sales-flow' || anchor === relayPaths.sales) return 'sales'
  if (anchor === relayPaths.messages || anchor === 'frequency-relay/inbox') return 'messages'
}
export function resolveApp(anchor: string) {
  if (relayWorkspace(anchor)) return 'messages'
  return productIds.find(id => slug(id)===anchor) ?? legacySlugs.get(anchor)
}
const money = (n: number) => '$' + amountText(n)
const hash = () => window.location.hash.slice(1)
const viewQuery = () => window.location.search
function listenForView(update: () => void) {
  window.addEventListener('popstate', update)
  window.addEventListener('frequency-app-view', update)
  return () => {
    window.removeEventListener('popstate', update)
    window.removeEventListener('frequency-app-view', update)
  }
}
function updateView(values:Record<string,string | null>) {
  const url = new URL(window.location.href)
  for(const [key,value] of Object.entries(values)) {
    if(value) url.searchParams.set(key,value)
    else url.searchParams.delete(key)
  }
  history.replaceState(history.state,'',url.pathname+url.search+url.hash)
  window.dispatchEvent(new Event('frequency-app-view'))
}
const emptyHash = () => ''
function listen(update: () => void) {
  window.addEventListener('hashchange', update)
  return () => window.removeEventListener('hashchange', update)
}
const directPrices: Partial<Record<ProductId, number>> = direct
const expandedPrices: Partial<Record<ProductId, number>> = expansions

const categoryArt: Record<ProductGroup,string> = {
  Community:'/brand/frequency/apps/community.webp',
  Personal:'/brand/frequency/apps/personal.webp',
  Business:'/brand/frequency/apps/business.webp',
  Network:'/brand/frequency/apps/network.webp',
}
const groupCopy: Record<ProductGroup,string> = {
  Community:'Find your people, meet in person and trade locally.',
  Personal:'Share your card, explore your chart and create.',
  Business:'Run a Space, from the first message to a return visit.',
  Network:'Connect independent Spaces or manage multiple locations.',
}
export { businessGroups }
function labelFor(id:ProductId) {
  if (isFeature(id)) return id==='match'?'Built in · Introductions':'Built in · '+featureHomes[id as keyof typeof featureHomes]
  return audience(id)
}
function offer(id:ProductId,note:AppNote) {
  if (note.phase==='Launch hold') return 'On hold'
  if (id==='device') return 'NFC kit · Pilot'
  if (id==='guide') return 'Space pilot'
  if (id==='qr') return 'Included in Business'
  if (id==='chart') return 'Personal + Business'
  if (id==='cards') return 'Virtual QR + physical NFC'
  if (id==='maps') return 'Business · Systems mapping'
  if (id==='partner') return 'Included with Collective, up to 10 partner Spaces'
  if (id==='network') return 'Included with Network'
  if (directPrices[id]) return 'Standalone · '+money(directPrices[id])+'/mo · Not on sale yet'
  if (sharedApp(id)) return audience(id)
  return PRODUCTS[id][1]==='Community' ? 'Free to start' : 'Space tools'
}
function hasScope(scope:string,id:ProductId,note:AppNote) {
  if (scope==='All apps') return true
  if (scope==='Built-in features') return isFeature(id)
  if (scope==='Standalone') return !!directPrices[id]
  if (scope==='Business add-ons') return !!expandedPrices[id]
  if (scope==='Connected Spaces') return PRODUCTS[id][1]==='Network'
  if (scope==='Pilots') return id==='guide'||id==='device'
  return scope===note.phase
}
export function filterLibrary(notes:AppNotes,query:string,category:string,scope:string){
  return appIds.filter(id=>{
    if (category!=='All apps'&&!inGroup(id,category)) return false
    const note=notes[id]
    if (!hasScope(scope,id,note)) return false
    const nested=allBuiltIns.filter(t=>t.hosts.includes(id)).map(t=>[t.label,t.home,t.about].join(' ')).join(' ')
    const sales = id === 'messages' ? [notes.sales.purpose, notes.sales.features, notes.sales.limits, notes.sales.starting, notes.sales.more].join(' ') : ''
    return matches([...PRODUCTS[id],labelFor(id),synonyms[id],appAliases[id],nested,sales,note.purpose,note.features,
      note.limits,note.advanced,note.pilot,note.starting,note.more,offer(id,note),note.phase].join(' '),query)
  })
}
export function featureResults(notes:AppNotes,query:string,group:ProductGroup,scope:string){
  return builtIns[group].filter(({id,label,about,home,hosts})=>{
    if (scope!=='All apps'&&scope!=='Built-in features'&&(!id||!hasScope(scope,id,notes[id]))) return false
    return matches([label,about,home,...hosts.map(k=>PRODUCTS[k][0]),id&&appAliases[id],id&&notes[id].features].join(' '),query)
  })
}


function AppCard({id}:{id:AppId}) {
  const [name,group]=PRODUCTS[id]
  const {does,tag}=stories[id]
  return <div className="ai-product" data-group={group}><a href={overviewUrl(id,true)} className="al-card" data-art="">
    <span className="al-banner" aria-hidden="true"><Illustration id={id} crop/></span>
    <AppIcon id={id}/>
    <div className="al-name">
      <h3>{name}</h3>
      <span className="al-tag" data-tag={tag}>{tag}</span>
    </div>
    <p>{does}</p>
  </a></div>
}
function FeatureLinks({group,features,compact}:{group:ProductGroup;features:BuiltIn[];compact:boolean}){
  if(!features.length) return null
  return <div className={'al-built'+(compact?' al-tight':'')} data-group={group}>
    <strong><Layers aria-hidden="true"/>Built in</strong>
    <div>{features.map(feature=><a key={feature.label} href={'#'+toolHash(feature)} aria-haspopup="dialog">
      <span>{feature.label}{feature.id==='housing'?' · On hold':''}{!compact&&<small>{feature.home}</small>}</span>
      {!compact&&<ChevronRight/>}
    </a>)}</div>
  </div>
}
function ToolInfo({tool,close,links}:{tool:BuiltIn;close:()=>void;links:Links}){
  const ref=useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    const dialog=ref.current
    dialog?.showModal()
    return ()=>dialog?.close()
  },[])
  return <dialog className="al-sheet al-feature-sheet" ref={ref} aria-labelledby="tool-label" onCancel={close}
    onClick={e=>{if(e.target===e.currentTarget)close()}}>
    <div className="al-feature-inner">
      <div className="al-sheet-nav"><span><Layers/> Built in</span><button aria-label="Close details" onClick={close}><X/></button></div>
      <div className="al-notes"><section><h2 id="tool-label">{tool.label}</h2><p>{tool.about}</p></section>
        <section><h3>Where to find it</h3><p>{tool.home}</p>
          {tool.hosts.length>0&&<div className="al-related">{tool.hosts.map(k=><a href={'#'+slug(k)} key={k}>
            <AppIcon id={k}/>{PRODUCTS[k][0]}<ArrowRight/>
          </a>)}</div>}
        </section>
        {links.launcher&&<a className="al-home-link" href={links.launcher}>Open my tools <ArrowUpRight/></a>}
        <small>Part of Frequency or a parent app. Access follows your role and plan.</small>
      </div>
    </div>
  </dialog>
}
function categoryOrder(group:ProductGroup,results:ProductId[]){
  if(group==='Business') return businessGroups.flatMap(row=>row.ids.filter(id=>results.includes(id)))
  return results.filter(id=>PRODUCTS[id][1]===group)
}

export function AppsLibrary({ notes: baseline, links }: Props) {
  // Sorting and the release review use complete app scope. Preserve the
  // earlier workspace-only figures when a Relay sub-view is selected.
  const notes = {...baseline}
  for (const id of appIds.filter(hasOverview)) {
    const plan = estimates[id]
    notes[id] = {...baseline[id],score:plan.percent,days:plan.lift.join('–'),next:plan.work+' '+baseline[id].next}
  }
  const params = new URLSearchParams(useSyncExternalStore(listenForView,viewQuery,emptyHash))
  const mode = params.get('view')==='apps' ? 'Apps' : params.get('view')==='built-in' ? 'Built in' : 'All'
  const category = PRODUCT_GROUPS.find(group=>group.toLowerCase()===params.get('category')) ?? 'All apps'
  const goal = goals.find(item=>item.key===params.get('task'))
  const query = params.get('q') ?? ''
  const term = query.trim()
  const scope = mode==='Built in' ? 'All apps' : scopes.find(item=>item===params.get('access')) ?? 'All apps'
  const list = params.get('layout')==='list'
  const order = (Object.keys(sortLabels) as Sort[]).find(key=>key===params.get('sort')) ?? 'auto'
  const [filters,setFilters] = useState(false)
  const current = useSyncExternalStore(listen,hash,emptyHash)
  const active = resolveApp(current)
  // Every link to an app, old or new, opens its one page. A built-in tool opens a short note.
  const overviewId = /^(about|sales)\//.test(current) ? findOverview(current.slice(6)) : active && hasOverview(active) ? active : undefined
  const tool=allBuiltIns.find(item=>item.id ? item.id===active : toolHash(item)===current)
  const resultsTop=useRef<HTMLDivElement>(null)
  const lastLink=useRef('')
  useEffect(()=>{
    if(overviewId||tool) return
    if(lastLink.current) {
      const origin = Array.from(resultsTop.current?.querySelectorAll('a') ?? []).find(a=>a.hash===lastLink.current)
      origin?.focus({preventScroll:true})
      origin?.scrollIntoView?.({block:'nearest'})
      lastLink.current=''
    }
  },[overviewId,tool])

  const overview=category==='All apps'
  const grouped=order==='auto'&&!term&&!goal
  const groups=PRODUCT_GROUPS.filter(group=>overview||group===category)
  const allApps=filterLibrary(notes,term,'All apps',scope).filter(id=>!goal||goal.apps.includes(id))
  const featuresFor=(group:ProductGroup)=>featureResults(notes,term,group,scope)
    .filter(feature=>!goal||relatedToGoal(feature,goal))
  const available=allApps.filter(id=>overview||inGroup(id,category))
  const results=mode==='Built in'?[]:available
  if(!grouped) results.sort((a,b)=>goal&&order==='auto'&&!term
    ? goal.apps.indexOf(a)-goal.apps.indexOf(b) : compareApps(a,b,order,term))
  const shelves=groups.map(group=>{
    const ids=categoryOrder(group,results).filter(id=>!overview||group!=='Business'||!sharedApp(id))
    const features=mode==='Apps'?[]:featuresFor(group)
    return {group,ids,features}
  }).filter(row=>row.ids.length||row.features.length)
  const sortedTools=shelves.flatMap(s=>s.features).sort((a,b)=>compareFeatures(a,b,order,term))
  const toolsCount=groups.flatMap(featuresFor).length
  const totalFeatures=sortedTools.length
  const appOrder=grouped?shelves.flatMap(s=>s.ids):results
  const filtered=!!term||!!goal||scope!=='All apps'||!overview
  const clear=()=>updateView({category:null,task:null,access:null,q:null,sort:null})
  function close(){
    history.replaceState(history.state,'',location.pathname+location.search)
    window.dispatchEvent(new Event('hashchange'))
  }
  function browse(values:Record<string,string|null>){
    updateView(values)
    if(resultsTop.current && resultsTop.current.getBoundingClientRect().top < 0) {
      resultsTop.current.scrollIntoView({block:'start'})
    }
  }
  const showGroup=(group:string)=>browse({category:group==='All apps'?null:group.toLowerCase()})
  const showTask=(task:string)=>browse({task:task===goal?.key?null:task})
  const cards=(ids:ProductId[])=>ids.length>0&&<div className={'ai-grid'+(list?' ai-list':'')}>
    {ids.filter(hasOverview).map(id=><AppCard key={id} id={id}/>)}
  </div>
  const allCount=(mode==='Built in'?0:allApps.length)+(mode==='Apps'?0:PRODUCT_GROUPS.flatMap(featuresFor).length)
  const choices=['All apps', ...PRODUCT_GROUPS] as const
  const choiceIcons={'All apps':LayoutGrid,Community:icons.circles,Personal:icons.spot,Business:BriefcaseBusiness,Network:icons.network}
  if (current === 'review') return <AppReview notes={notes}/>
  if (overviewId) return <AppOverview key={current} id={overviewId} links={links} related={notes[overviewId].related} order={appOrder} inLibrary />
  return <article className="apps-library ai-directory">
    {!links.externalNav && <nav className="al-bar" aria-label="Explore Frequency">
      <a href={links.library}><ArrowLeft /> Build library</a>
      <div>
        {links.launcher && <a href={links.launcher}>My apps</a>}
        {links.map && <a href={links.map}>System map</a>}
        <a href={links.planner}>Plan builder</a>
        {links.audit && <a href={links.audit}>Spaces audit</a>}
      </div>
    </nav>}
    <header className="ai-heading">
      <Signal/>
      <h1>App library</h1>
      <p>Every Frequency app, what it does and what it takes to use it.</p>
      <div className="ai-search">
        <Search aria-hidden="true"/>
        <Input variant="seamless" type="search" aria-label="Search apps and features" placeholder="Search apps, tools or tasks" value={query}
          onChange={event=>updateView({q:event.target.value})} />
        {query && <button onClick={()=>updateView({q:null})} aria-label="Clear search"><X /></button>}
      </div>
    </header>
    <div className="ai-body">
      <aside aria-label="Browse the library" className="ai-sidebar">
        <div className="ai-mobile">
          <label>Category
            <Select variant="seamless" value={category} onChange={e=>showGroup(e.target.value)}>
              {choices.map(name=><option key={name} value={name}>{name==='All apps'?'All categories':name}</option>)}
            </Select>
          </label>
          <label>Task
            <Select variant="seamless" value={goal?.key ?? ''} onChange={e=>browse({task:e.target.value || null})}>
              <option value="">All tasks</option>
              {goals.map(item=><option key={item.key} value={item.key}>{item.label}</option>)}
            </Select>
          </label>
        </div>
        <div className="ai-side-heading">Categories</div>
        <nav className="ai-categories" aria-label="App categories">
          {choices.map(name=>{
            const Icon=choiceIcons[name]
            const count=name==='All apps'?allCount:categoryTotal(name,allApps,featuresFor(name),mode)
            const label=name==='All apps'?'All categories':name
            return <button key={name} aria-label={label} aria-pressed={name===category} data-group={name} onClick={()=>showGroup(name)}>
              <Icon aria-hidden="true"/><span>{label}</span><small>{count}</small>
            </button>
          })}
        </nav>
        <div className="ai-side-heading">By task</div>
        <nav className="ai-tasks" aria-label="Browse by task">
          {goals.map(item=><button key={item.key} aria-pressed={goal===item} onClick={()=>showTask(item.key)}>
            {item.label}{goal===item&&<X aria-hidden="true"/>}
          </button>)}
        </nav>
      </aside>
      <div className="ai-results" ref={resultsTop} onClickCapture={event=>{
        const a=event.target instanceof Element?event.target.closest('a'):null
        if(a?.hash) lastLink.current=a.hash
      }}>
        <div className="ai-controls">
          <div className="al-types" role="group" aria-label="What to explore">
            {(['All','Apps','Built in'] as const).map(name=>
              <button key={name} aria-pressed={mode===name} onClick={()=>{
                updateView({view:name==='All'?null:name==='Apps'?'apps':'built-in',
                  ...(name==='Built in'?{access:null}:{})})
                setFilters(false)
              }}>
                {name}{name!=='All'&&<span>{name==='Apps'?available.length:toolsCount}</span>}
              </button>)}
          </div>
          <div className="ai-commands">
            {mode!=='Built in'&&<button className="ai-filter" aria-expanded={filters} aria-controls="al-filter-options" onClick={()=>setFilters(!filters)}>
              <SlidersHorizontal aria-hidden="true"/>Filters
            </button>}
            <label className="ai-sort">
              <ArrowUpDown aria-hidden="true" />
              <Select variant="seamless" aria-label="Sort apps" value={order} onChange={e=>updateView({sort:e.target.value==='auto'?null:e.target.value})}>
                {(Object.keys(sortLabels) as Sort[]).map(key=>
                  <option key={key} value={key}>{key==='auto'&&(term||goal)?'Best match':sortLabels[key]}</option>)}
              </Select>
            </label>
            {mode!=='Built in'&&<div className="al-views" role="group" aria-label="View">
              <button aria-label="Grid view" aria-pressed={!list} onClick={()=>updateView({layout:null})}><LayoutGrid /></button>
              <button aria-label="List view" aria-pressed={list} onClick={()=>updateView({layout:'list'})}><List /></button>
            </div>}
          </div>
        </div>
        {mode!=='Built in'&&<div className="ai-filters" hidden={!filters} id="al-filter-options">
          <label>Access
            <Select variant="seamless" aria-label="Filter by access" value={scope}
              onChange={e=>{updateView({access:e.target.value==='All apps'?null:e.target.value});setFilters(false)}}>
              <option value="All apps">All apps</option>
              {scopes.slice(1,5).map(name=><option key={name}>{name}</option>)}
            </Select>
          </label>
        </div>}
        <div className="ai-status">
          <span role="status">
            {mode!=='Built in'&&results.length+(results.length===1?' app':' apps')}
            {mode!=='Apps'&& (mode==='All'?' · ':'')+totalFeatures+(totalFeatures===1?' built-in tool':' built-in tools')}
          </span>
          {!overview&&<button onClick={()=>showGroup('All apps')}>{category} <X/></button>}
          {goal&&<button onClick={()=>showTask(goal.key)}>{goal.label} <X/></button>}
          {scope!=='All apps'&&<button onClick={()=>updateView({access:null})}>{scope} <X/></button>}
          {filtered&&<button className="ai-reset" onClick={clear}>Clear filters</button>}
        </div>
        {results.length===0 && !totalFeatures ? (
          <div className="al-empty">
            <Search/>
            <h2>No matches in this view</h2>
            <button className="al-action" onClick={()=>{clear();updateView({view:null})}}>Show everything</button>
          </div>
        ) : !grouped ? (
          <div>{cards(results)}
            <FeatureLinks group={groups[0]} features={sortedTools} compact={false}/>
          </div>
        ) : (
          <div className="al-shelves">
            {shelves.map(({group,ids,features})=>
              <section className="al-section" key={group} data-group={group} aria-label={group}>
                <div className="al-band">
                  {/* eslint-disable-next-line @next/next/no-img-element -- The offline catalog inlines these four decorative headers. */}
                  <img className="al-category-art" src={categoryArt[group]} alt="" loading="lazy" decoding="async" />
                  <div><h2>{group}</h2><p>{groupCopy[group]}</p></div>
                  {overview&&<button className="al-see" onClick={()=>showGroup(group)} aria-label={'Explore '+group}>Explore <ArrowRight/></button>}
                </div>
                <div id={'shelf-'+group} className="al-shelf-content">
                  {group==='Business'&&ids.length>0 ? <div className="al-clusters">{businessGroups.map(row=>{
                    const subset=row.ids.filter(id=>ids.includes(id))
                    return subset.length>0 && <div className="al-cluster" key={row.title}>
                      <h3>{row.title}</h3>
                      {cards(subset)}
                    </div>
                  })}</div> : cards(ids)}
                  <FeatureLinks group={group} features={features} compact={mode==='All'}/>
                </div>
              </section>
            )}
          </div>
        )}
      </div>
    </div>
      <div className="al-end">
        <span>
          Access depends on your account and your Space’s plan.
        </span>
        <a className="ar-entry" href="#review">Release review <ArrowRight aria-hidden="true"/></a>
      </div>
      {tool && <ToolInfo key={current} tool={tool} close={close} links={links}/>}
    </article>
}
