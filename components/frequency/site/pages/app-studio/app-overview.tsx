'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, ArrowUpRight, Check, Link2, Maximize2, X } from 'lucide-react'
import { appIds, businessGroups, PRODUCTS, type ProductId } from '@/lib/apps/products'
import { direct } from '@/lib/apps/plan-preview'
import { catalogItem } from '@/lib/billing/pricing-keys'
import { NETWORK_PLAN } from '@/lib/pricing/plans'
import { AppIcon } from './app-icon'
import { Illustration } from '../tools/illustration'
import { hasOverview, overviewUrl, relatedApps, screenUrl, stories, type AppId, type Links } from './app-overviews'
import { SampleUsage } from './sample-usage'
import { Input } from '@/components/ui/field'
import './apps-library.css'
import './app-overview.css'
import './app-art.css'

export function destinations(id: AppId, links: Links) {
  const actions: { label: string; href: string }[] = []
  if (id === 'market') return actions
  const add = (label: string, href?: string) => {
    if (href && !actions.some(action => action.href === href)) actions.push({ label, href })
  }
  if (links.demos?.[id]) {
    add(id === 'chart' ? 'Preview my chart' : 'Open preview', links.demos[id])
    if (id === 'chart') add('Preview client reports', links.demos.chart + '#business')
  } else if (id === 'guide') {
    add('Review questions in Relay', links.space?.entries.guide ?? links.space?.entries.messages)
  } else if (id === 'messages') {
    add('Open Inbox', links.space?.entries.messages)
    add('Open Sales Flow', links.space?.entries.sales)
  } else {
    const personal = links.entries?.[id]
    if (id === 'audio') add('Open Listen', links.entries?.listen)
    add(id === 'chart' ? 'My chart' : id === 'maps' ? 'My maps' : 'Open ' + PRODUCTS[id][0], personal)
    if (id !== 'cards') {
      add(id === 'chart' ? 'Client reports' : personal || id === 'audio' ? 'Manage in Space' : 'Open ' + PRODUCTS[id][0], links.space?.entries[id])
    }
  }
  return actions
}

/** The group a person browses to find this app. Business is large, so it names the shelf too. */
export function shelfOf(id: AppId) {
  const group = PRODUCTS[id][1]
  const shelf = group === 'Business' && businessGroups.find(row => row.ids.includes(id))
  return shelf ? group + ' · ' + shelf.title : group
}

/** The price in a few words, read from the same catalog the pricing page uses. */
export function priceOf(id: AppId) {
  const monthly = (key: 'business_base' | 'collective_base') => '$' + catalogItem(key).month.listCents / 100 + ' a month'
  switch (stories[id].tag) {
    case 'Free': return 'Free'
    case 'Business': return 'Business, from ' + monthly('business_base')
    case 'Collective': return 'Collective, ' + monthly('collective_base')
    case 'Network': return 'Network, from $' + NETWORK_PLAN.monthlyCents / 100 + ' a month'
    case 'Pilot': return 'Pilot'
    case 'On hold': return 'On hold'
  }
}

function Screen({ id }: { id: AppId }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const name = PRODUCTS[id][0]
  // eslint-disable-next-line @next/next/no-img-element -- a fixed, already compressed picture; the offline catalog inlines it.
  const image = <img src={screenUrl(id)} alt={name + ': ' + stories[id].screen} decoding="async" />
  return <figure className="ao-screen">
    <button type="button" onClick={() => dialog.current?.showModal()} aria-label={'See the ' + name + ' screen larger'}>
      {image}<Maximize2 aria-hidden="true" />
    </button>
    <figcaption>{stories[id].screen}</figcaption>
    <dialog ref={dialog} aria-label={name + ' screen'} onClick={e => { if (e.target === e.currentTarget) dialog.current?.close() }}>
      <button type="button" onClick={() => dialog.current?.close()} aria-label="Close"><X aria-hidden="true" /></button>
      {image}
    </dialog>
  </figure>
}

/** One page per app, used for browsing and for selling: what it does, how to start and what it costs. */
export function AppOverview({ id, links, related, order = appIds, inLibrary = false }: { id: AppId; links: Links; related: ProductId[]; order?: ProductId[]; inLibrary?: boolean }) {
  const [name, group] = PRODUCTS[id]
  const story = stories[id]
  const [copy, setCopy] = useState('')
  const article = useRef<HTMLElement>(null)
  const actions = destinations(id, links)
  const library = inLibrary ? '#' : '/build/apps'
  const sequence = [...new Set(order)].filter(hasOverview)
  const position = sequence.indexOf(id)
  const next = position >= 0 && sequence.length > 1 ? sequence[(position+1)%sequence.length] : undefined
  const others = relatedApps(id, related)
  const solo = Object.hasOwn(direct, id) ? direct[id as keyof typeof direct] : 0
  useEffect(() => {
    const title = document.title
    document.title = name + ' · Frequency Apps'
    article.current?.focus({ preventScroll:true })
    if (inLibrary) article.current?.scrollIntoView?.({ block:'start' })
    return () => { document.title = title }
  }, [name, inLibrary])
  async function share() {
    try {
      await navigator.clipboard.writeText(location.href)
      setCopy('Copied')
    } catch {
      setCopy(location.href)
    }
  }
  return <article ref={article} tabIndex={-1} aria-label={name} className="apps-library ao-page">
    <nav className="al-bar" aria-label="App navigation">
      <a href={library}><ArrowLeft aria-hidden="true" /> App library</a>
      <button className="ao-copy" type="button" onClick={share}>
        {copy === 'Copied' ? <Check aria-hidden="true" /> : <Link2 aria-hidden="true" />}
        <span data-copied={copy==='Copied' || undefined} aria-live="polite">{copy === 'Copied' ? 'Copied' : 'Copy link'}</span>
      </button>
    </nav>
    {copy && copy !== 'Copied' && <Input variant="seamless" className="al-copy" aria-label="Page address" readOnly value={copy} onFocus={e => e.target.select()} />}
    <div data-group={group} className="ao-content">
      <header className="ao-hero">
        <div className="ao-art" aria-hidden="true"><Illustration id={id} fill /></div>
        <div className="ao-brand">
          <AppIcon id={id} />
          <div><span className="ao-kicker">{shelfOf(id)}</span><h1>{name}</h1></div>
        </div>
        <p className="ao-does">{story.does}</p>
        <div className="ao-actions">
          {actions.map(({label, href}, i) => <a key={href} className={i === 0 ? 'al-action' : 'ao-text-link'} href={href}>{label}<ArrowUpRight aria-hidden="true" /></a>)}
          {!actions.length && id !== 'market' && <a className="al-action" href={links.planner}>Compare plans<ArrowRight aria-hidden="true" /></a>}
          <span className="ao-price">{priceOf(id)}</span>
        </div>
        <SampleUsage id={id} trial={links.trial}/>
      </header>
      <Screen key={id} id={id}/>
      <section className="ao-points" aria-label="What you can do">
        {story.points.map(([title, detail]) => <div key={title}><h2>{title}</h2><p>{detail}</p></div>)}
      </section>
      <div className="ao-begin">
        <section aria-labelledby="ao-start">
          <h2 id="ao-start">How to start</h2>
          <ol>{story.start.map(step => <li key={step}>{step}</li>)}</ol>
        </section>
        <section aria-labelledby="ao-cost">
          <h2 id="ao-cost">What it costs</h2>
          <strong>{priceOf(id)}</strong>
          <p>{story.access}</p>
          {solo > 0 && <p>A plan with only {name} is planned at ${solo} a month. It is not on sale yet.</p>}
          {id !== 'market' && <a className="ao-text-link" href={links.planner}>Compare plans <ArrowRight aria-hidden="true" /></a>}
        </section>
      </div>
      {others.length > 0 && <section className="ao-related" aria-label="Works well with">
        <h2>Works well with</h2>
        <div>{others.map(other => <a key={other} href={overviewUrl(other, inLibrary)} data-group={PRODUCTS[other][1]}>
          <AppIcon id={other} /><span>{PRODUCTS[other][0]}</span><ArrowRight aria-hidden="true" />
        </a>)}</div>
      </section>}
      <nav className="ao-continue" aria-label="More apps">
        <a className="ao-text-link" href={library}><ArrowLeft aria-hidden="true" />App library</a>
        {next && <a className="ao-text-link" href={overviewUrl(next, inLibrary)}>Next · {PRODUCTS[next][0]} <ArrowRight aria-hidden="true" /></a>}
      </nav>
    </div>
  </article>
}
