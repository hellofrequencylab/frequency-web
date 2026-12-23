'use client'

import Link from 'next/link'
import { useState } from 'react'
import { Signal } from './signal'
import { ArrowLeft, ArrowUpRight, Search, X, ChevronUp } from 'lucide-react'
import { appSlug, type ProductId } from '@/lib/apps/products'
import { Input } from '@/components/ui/field'
import './apps-library.css'
import './spaces-audit.css'

const labels = { decisions:'What changed', info:'modules', fn:'functions', screens:'pages' }
type View = keyof typeof labels
const views = Object.keys(labels) as View[]
const targets = ['staff','events','built-in/space-home','built-in/capture','time','messages','cards','partner'] as const
function target(index: number) {
  const id = targets[index]
  return '/build/apps#' + (id.startsWith('built-in/') ? id : appSlug(id as ProductId))
}
export function SpacesAudit({ rows }: {rows:Record<View,string[][]>}) {
  const [view, setView] = useState<View>('decisions')
  const [term,setTerm] = useState('')
  const matches = rows[view].filter(row=>row.join(' ').toLowerCase().includes(term.trim().toLowerCase()))
  return <article id="spaces-audit" className="apps-library space-audit">
    <nav className="al-bar" aria-label="Explore Frequency">
      <Link href="/build/apps" prefetch={false}><ArrowLeft/> App library</Link>
      <div><Link prefetch={false} href="/build/apps?view=apps&category=business">Business apps</Link>
        <Link prefetch={false} href="/apps">My apps</Link></div>
    </nav>
    <header className="al-hero"><div><h1>Spaces and apps</h1>
      <p>Find where each Space tool lives and which permissions control it.</p></div><Signal/></header>
    <div className="audit-controls">
      <nav aria-label="Audit views" className="al-tabs">{views.map(key=><button key={key} type="button"
        onClick={()=>{setView(key);setTerm('')}} aria-pressed={view===key}>
        {key==='decisions'?'':rows[key].length+' '}{labels[key]}
      </button>)}</nav>
      <div className="al-search"><Search aria-hidden size={17}/><Input variant="seamless" type="search" aria-label="Search this view"
        placeholder="Find a tool or route" value={term} onChange={event=>setTerm(event.target.value)}/>
        {term && <button type="button" aria-label="Clear search" onClick={()=>setTerm('')}><X aria-hidden/></button>}
      </div>
    </div>
    <p role="status">{matches.length} of {rows[view].length} · {view==='decisions'?'Library changes':view==='info'?'Space modules':view==='fn'?'Permissions':'Space routes'}</p>
    {!matches.length&&<button type="button" onClick={()=>setTerm('')}>No matches. Clear search</button>}
    <div className={view==='decisions'?'audit-decisions':'audit-list'}>
    {matches.map(row=>{
      const [a,b,c,d,e,f,g,h]=row
      if(view==='decisions')return <section key={b}><small>{a} · {b}</small><h2>{c}</h2><p>{d}</p>
        <Link href={target(rows.decisions.indexOf(row))} prefetch={false}>View in library <ArrowUpRight size={15}/></Link></section>
      return <section key={a+b}><div>{view==='info'?<><strong>{a}</strong><small>{e} · {f}</small><code>{g}</code></>:
        <code>{view==='screens'?'/spaces/[slug]/':''}{a}</code>}</div><div>
        <strong>{view==='info'?c+' · ':''}{b}</strong><p>{view==='info'?d:c}</p>{h&&<small>{h}</small>}</div></section>
    })}</div>
    {matches.length>8 && <a className="audit-return" href="#spaces-audit"><ChevronUp aria-hidden/> Back to filters</a>}
    <footer>Availability depends on your role, plan and Space menu. <Link href="/build/apps?view=built-in" prefetch={false}>Browse built-in tools <ArrowUpRight size={15}/></Link></footer>
  </article>
}
