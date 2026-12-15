'use client'

import { useEffect, useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { chipClasses } from '@/components/ui/chip'
import { Input } from '@/components/ui/field'
import { isError } from '@/lib/action-result'
import { listWorkViews, removeWorkView, saveWorkView, shareWorkView } from '@/lib/work-views/saved-view-actions'
import { SAVED_VIEW_NAME_MAX, viewQueryKey, type SavedView, type WorkViewScreen } from '@/lib/work-views/saved-views'

// THE VIEWS ROW (owner 2026-12-15: "I want to be able to see different views"). One row of named views
// above the view bar: the screen's starter views, then the ones this person saved and the ones the team
// shares. A view is a name over the address, so opening one is following a link. Save view appears only
// when what is on screen is not a view yet; a view you made can be shared with the team or removed.

interface Starter {
  key: string
  name: string
  query: Record<string, string>
}

export function SavedViews({
  slug,
  screen,
  query,
  starters,
  allLabel,
  onOpen,
}: {
  slug: string
  screen: WorkViewScreen
  /** What the address shows now, cleaned (viewQueryFromParams). */
  query: Record<string, string>
  starters: readonly Starter[]
  /** The plain screen with nothing chosen ("All projects"). */
  allLabel: string
  onOpen: (query: Record<string, string>) => void
}) {
  const [views, setViews] = useState<SavedView[]>([])
  const [naming, setNaming] = useState(false)
  const [name, setName] = useState('')
  const [share, setShare] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()

  // The starter views still work when the saved ones cannot be read, so a failed read draws nothing extra.
  useEffect(() => {
    let live = true
    listWorkViews(slug, screen)
      .then((found) => {
        if (live) setViews(found)
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [slug, screen])
  const refresh = async () => {
    try {
      setViews(await listWorkViews(slug, screen))
    } catch {
      /* keep what is on screen */
    }
  }

  const here = viewQueryKey(query)
  const current = views.find((v) => viewQueryKey(v.query) === here) ?? null
  const known = here === '' || current !== null || starters.some((s) => viewQueryKey(s.query) === here)

  const save = () => {
    setError(null)
    start(async () => {
      const res = await saveWorkView(slug, screen, { name, query, shared: share })
      if (isError(res)) {
        setError(res.error)
        return
      }
      setNaming(false)
      setName('')
      setShare(false)
      await refresh()
    })
  }
  const act = (run: () => Promise<{ error: string } | { data: void }>) => {
    setError(null)
    start(async () => {
      const res = await run()
      if (isError(res)) setError(res.error)
      await refresh()
    })
  }

  const chip = (key: string, label: string, q: Record<string, string>, note?: string) => {
    const on = viewQueryKey(q) === here
    return (
      <button key={key} type="button" aria-pressed={on} title={note} className={chipClasses(on, 'shrink-0')} data-saved-view={key} onClick={() => onOpen(q)}>
        {label}
      </button>
    )
  }

  return (
    <div className="space-y-2" data-saved-views={screen}>
      <div role="group" aria-label="Views" className="-mx-1 flex items-center gap-2 overflow-x-auto px-1 pb-1 md:flex-wrap md:overflow-visible md:pb-0">
        {chip('all', allLabel, {})}
        {starters.map((s) => chip(s.key, s.name, s.query))}
        {views.map((v) => chip(v.id, v.name, v.query, v.mine ? (v.shared ? 'Yours, shared with the team' : 'Yours, private') : 'Shared by a teammate'))}
        {!known && !naming ? (
          <Button type="button" size="sm" variant="ghost" className="shrink-0" onClick={() => setNaming(true)}>
            Save view
          </Button>
        ) : null}
      </div>
      {naming ? (
        <div className="flex flex-wrap items-center gap-2" data-saved-view-form>
          <Input
            aria-label="Name this view"
            className="w-56"
            value={name}
            maxLength={SAVED_VIEW_NAME_MAX}
            autoFocus
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                if (name.trim()) save()
              }
            }}
            placeholder="Name this view"
          />
          <Checkbox checked={share} onChange={(e) => setShare(e.target.checked)} label="Share with the team" />
          <Button type="button" size="sm" variant="secondary" disabled={pending || !name.trim()} onClick={save}>
            Save
          </Button>
          <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => { setNaming(false); setError(null) }}>
            Cancel
          </Button>
        </div>
      ) : null}
      {current?.mine && !naming ? (
        <div className="flex flex-wrap items-center gap-2 text-meta text-muted" data-saved-view-own={current.id}>
          <span>{current.shared ? 'Your view, shared with the team.' : 'Your view. Only you see it.'}</span>
          <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => act(() => shareWorkView(slug, current.id, !current.shared))}>
            {current.shared ? 'Stop sharing' : 'Share with the team'}
          </Button>
          <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => act(() => removeWorkView(slug, current.id))}>
            Remove view
          </Button>
        </div>
      ) : null}
      {error ? <p className="text-meta text-danger" role="alert">{error}</p> : null}
    </div>
  )
}
