'use client'

import Link from 'next/link'
import { useCallback, useState } from 'react'
import { ArrowRight, Search } from 'lucide-react'
import { Input } from '@/components/ui/field'
import { PRODUCTS } from '@/lib/apps/products'
import { tasks } from '@/lib/apps/task-index'
import { stories } from '../app-studio/app-stories'
import { rankedApps } from '../app-studio/ranked-apps'
import { starts, limited, description, toolPath } from './offers'
import { Illustration } from './illustration'
import style from './sales.module.css'

export function ToolDirectory() {
  const [query, search] = useState('')
  // Keep a task typed into the server-rendered field while the client loads.
  const readInitialTask = useCallback((field: HTMLInputElement | null) => {
    if (field?.value) search(field.value)
  }, [])
  const ids = rankedApps(query)
  return (
    <section className={style.sales}>
      <div className={style.head}>
        <span className={style.kicker}>Frequency tools</span>
        <h1>What do you want to do?</h1>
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
        <div className={style.chips}>
          {['Mind map', 'Scheduling', 'QR code', 'Birth chart', 'Host an event', 'Check in'].map((term) => (
            <button
              key={term}
              type="button"

              aria-pressed={query === term}
              onClick={() => search(term)}
            >
              {term}
            </button>
          ))}
          {query && (
            <button type="button" onClick={() => search('')}>
              Show all
            </button>
          )}
        </div>
      </div>
      <div className={style.sort}>
        <p role="status">
          {ids.length === 0
            ? 'Try a shorter phrase or pick a task above.'
            : ids.length + ' ' + (ids.length === 1 ? 'tool' : 'tools')}
        </p>
        <Link className={style.link} href="/apps">
          My apps <ArrowRight aria-hidden size={16} />
        </Link>
      </div>
      <div className={style.cards}>
        {ids.map((id) => {
          const story = stories[id],
            start = starts[id],
            name = PRODUCTS[id][0]
          return (
            <article key={id} className={style.card}>
              <div className={style.art}>
                <Illustration id={id} />
              </div>
              <div className={style.copy}>
                <span className={style.kicker}>
                  {name} · {id === 'qr' ? 'Free static codes' : story.tag}
                </span>
                <h2>{tasks[id][0]}</h2>
                <p>{description(id)}</p>
                <div className={style.ctas}>
                  {start && !limited(id) && (
                    <Link className={style.link} href={start[0]}>
                      {start[1]} <ArrowRight aria-hidden size={17} />
                    </Link>
                  )}
                  {id !== 'maps' && id !== 'qr' && (
                    <Link
                      className={style.link}
                      aria-label={(limited(id) ? 'Availability of ' : start ? 'Details for ' : 'Explore ') + name}
                      href={toolPath(id)}
                    >
                      {limited(id) ? 'Availability' : start ? 'Details' : 'Explore ' + name}
                      {!start && <ArrowRight size={17} aria-hidden />}
                    </Link>
                  )}
                </div>
              </div>
            </article>
          )
        })}
      </div>
      <div className={style.end}>
        <Link className={style.link} href="/pricing#app-catalog">
          Compare plans <ArrowRight size={17} aria-hidden />
        </Link>
      </div>
    </section>
  )
}
