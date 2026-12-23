'use client'

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { LayoutGrid, Library, SlidersHorizontal, Store } from 'lucide-react'
import type { AppNotes } from '@/app/(marketing)/build/apps/app-notes'
import type { Destination } from '@/lib/apps/products'
import type { Runner, ServerResult } from '@/lib/apps/plan-rehearsal'
import { amountText, measures } from '@/lib/apps/plan-preview'
import { AppShelf } from './app-shelf'
import { AppsLibrary } from './apps-library'
import type { Links } from './app-overviews'
import { PlanBuilder } from './plan-builder'
import './member-explorer.css'

function observe(update: () => void) {
  window.addEventListener('hashchange', update)
  window.addEventListener('popstate', update)
  return () => {
    window.removeEventListener('hashchange', update)
    window.removeEventListener('popstate', update)
  }
}

const fragment = () => location.hash.slice(1)
const tabs = [
  ['library', 'App library', Library],
  ['my-apps', 'Personal', LayoutGrid],
  ['space-apps', 'Sample Studio', Store],
  ['plans', 'Build your plan', SlidersHorizontal],
] as const

type Shelf = { entries: Destination[]; home: string | null; scope: string }
type Props = {
  notes: AppNotes
  links: Links
  personal: Shelf
  studio: Shelf
  openStudio: boolean
  initialTrial: ServerResult
  testPlanAction: Runner
}

// Only mounted for the isolated sample owner. The URL keeps the existing library
// filters and detail links intact while switching views in the same signed-in shell.
export function MemberExplorer({notes, links, personal, studio, openStudio, initialTrial, testPlanAction}: Props) {
  const hash = useSyncExternalStore(observe, fragment, () => openStudio ? 'space-apps' : '')
  const section = hash==='my-apps'||hash==='space-apps' ? hash :
    ['plans','app-catalog','features'].includes(hash) ? 'plans' : 'library'
  const space = section==='space-apps'
  const shelf = space ? studio : personal
  const [trial, setTrial] = useState(initialTrial)
  const run = useCallback<Runner>(async request => {
    const current = await testPlanAction(request)
    if (current) setTrial(current)
    return current
  }, [testPlanAction])
  const header = useRef<HTMLElement>(null)
  const previous = useRef(section)
  useEffect(() => {
    if (!openStudio) return
    const url = new URL(location.href)
    if (!url.searchParams.has('space')) return
    url.searchParams.delete('space')
    if (!url.hash) url.hash = 'space-apps'
    history.replaceState(history.state, '', url)
    window.dispatchEvent(new Event('hashchange'))
  }, [openStudio])
  useEffect(() => {
    if (hash==='app-catalog'||hash==='features') {
      document.getElementById(hash)?.scrollIntoView?.({block:'start'})
    } else if (previous.current!==section && !hash.includes('/')) {
      header.current?.scrollIntoView?.({block:'start'})
    }
    previous.current = section
  }, [hash, section])
  const summary = trial.summary
  return <section className="member-explorer" aria-label="Local member workspace">
    <nav className="me-navigation" ref={header} aria-label="Explore Frequency">
      {tabs.map(([key, title, Icon]) =>
        <a key={key} href={'#'+key} aria-current={section===key?'page':undefined}>
          <Icon size={17} aria-hidden/>{title}
        </a>
      )}
    </nav>
    {section==='plans' ?
      <PlanBuilder site initialTrial={trial} libraryHref="#" testPlanAction={run}/> :
    section==='library' ?
      <div className="bl-root me-library" data-theme="stage">
        <AppsLibrary notes={notes} links={{...links, trial, externalNav:true, planner:'#plans', launcher:'#my-apps',
          space:links.space && {...links.space, launcher:'#space-apps'}}}/>
      </div> :
      <>
        <h1 className="me-title">{space?'Sample Studio':'My apps'}</h1>
        {space && summary && <details className="mb-6 text-body-sm">
          <summary className="cursor-pointer py-2 font-semibold">
            Local test · {summary.title} · {summary.expired ? 'Period ended' : '$' + summary.total.toLocaleString('en-US') + (summary.interval === 12 ? ' upfront' : '/mo')} · View usage
          </summary>
          <p className="mb-3">Month {trial.state.month} of the simulation. App access and billing stay unchanged.</p>
          <dl className="mb-3 grid gap-x-10 gap-y-2 sm:grid-cols-2">
            {measures.filter(m => Object.hasOwn(summary.limits,m.key)).map(m =>
              <div key={m.key} className="flex justify-between gap-3">
                <dt>{m.label}</dt>
                <dd className="tabular-nums">{(trial.state.used[m.key] ?? 0).toLocaleString('en-US')} / {amountText(summary.limits[m.key])}</dd>
              </div>
            )}
          </dl>
          <a className="font-semibold text-primary hover:underline" href="#plans">Adjust the plan</a>
        </details>}
        <AppShelf key={shelf.scope} {...shelf} current={space?'sample-studio':''} showOverviews embedded spaces={[]}/>
      </>}
    <nav className="me-more" aria-label="More from Build">
      <a href={links.library}>Build library</a>
      {links.map && <a href={links.map}>System map</a>}
      {links.audit && <a href={links.audit}>Spaces audit</a>}
    </nav>
  </section>
}
