'use client'

import Link from 'next/link'
import { useCallback, useState } from 'react'
import { ArrowUpRight, Search } from 'lucide-react'
import { Input } from '@/components/ui/field'
import { PRODUCTS } from '@/lib/apps/products'
import { tasks } from '@/lib/apps/task-index'
import { stories, type AppId } from '../app-studio/app-stories'
import { rankedApps } from '../app-studio/ranked-apps'
import style from './tools.module.css'

const starts: Partial<Record<AppId, [string, string]>> = {
  qr: ['/tools/qr', 'Make a free static code'],
  maps: ['/tools/mindmap', 'Make a mind map'],
  events: ['/post-your-event', 'Start an event'],
  spot: ['/free-spotlight', 'Create a profile'],
  web: ['/launch-your-website', 'Start a website'],
  drive: ['/email-marketing', 'Try the email builder'],
}

export function ToolDirectory() {
  const [query, search] = useState('')
  // Keep a task typed into the server-rendered field while the client loads.
  const readInitialTask = useCallback((field: HTMLInputElement | null) => {
    if (field?.value) search(field.value)
  }, [])
  const ids = rankedApps(query)
  return (
    <section className={'sec ' + style.wrap}>
      <span className="label">Frequency tools</span>
      <h1 className="h-l">What do you want to do?</h1>
      <p className="body-l">Start with a task. See what you can try here and what needs a Space.</p>
      <label className={style.search}>
        <Search aria-hidden />
        <Input
          ref={readInitialTask}
          variant="seamless"
          type="search"
          aria-label="Find a tool"
          placeholder="Try appointment scheduling"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
      </label>
      <div className={style.row}>
        {['Mind map', 'Scheduling', 'QR code', 'Birth chart', 'Host an event', 'Check in'].map((term) => (
          <button
            key={term}
            type="button"
            className="btn btn-ghost"
            aria-pressed={query === term}
            onClick={() => search(term)}
          >
            {term}
          </button>
        ))}
        {query && (
          <button type="button" className="btn btn-ghost" onClick={() => search('')}>
            Show all
          </button>
        )}
      </div>
      <p role="status">
        {ids.length === 0
          ? 'Try a shorter phrase or pick a task above.'
          : ids.length + ' ' + (ids.length === 1 ? 'tool' : 'tools')}
      </p>
      <div className={style.cards}>
        {ids.map((id) => {
          const story = stories[id],
            start = starts[id],
            limited = ['Pilot', 'On hold'].includes(story.tag)
          return (
            <article key={id} className={style.card}>
              <span className="label">
                {PRODUCTS[id][0]} · {id === 'qr' ? 'Free static codes · ' + story.tag + ' managed codes' : story.tag}
              </span>
              <h2>{tasks[id][0]}</h2>
              <p>
                {id === 'chart'
                  ? 'Read one birth chart with OneSky. Comparing two charts is planned.'
                  : id==='maps' ? 'Turn an outline into a map, edit it and download it without signing in.'
                  : id==='qr' ? 'Download a permanent code for free. Managed codes let you change the destination later.'
                  : story.does}
              </p>
              {start && !limited && (
                <Link className="btn hot" href={start[0]}>
                  {start[1]} <ArrowUpRight aria-hidden size={18} />
                </Link>
              )}
              <details>
                <summary>{limited ? 'Availability' : 'How to start'}</summary>
                <p>{story.access}</p>
                {!limited && (
                  <ol>
                    {story.start.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ol>
                )}
              </details>
            </article>
          )
        })}
      </div>
      <p>
        Already a member? <Link href="/apps">Open My apps</Link> or{' '}
        <Link href="/pricing#app-catalog">compare plans</Link>.
      </p>
    </section>
  )
}
