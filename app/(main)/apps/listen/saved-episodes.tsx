'use client'

import { useEffect, useState } from 'react'
import {
  applyBookmarkSync, readBookmarkSync, removeEpisodeBookmarks, ShowEpisodes, useEpisodeBookmarks, type ShowEpisodeItem,
} from '@/components/airwaves/show-episodes'
import { buttonClasses } from '@/components/ui/button'
import { setEpisodeSaved, syncSavedEpisodes } from '@/lib/airwaves/bookmark-actions'
import { mergeSavedAfterSync } from '@/lib/airwaves/saved-sync'
import { loadBookmarks } from './actions'

/** The names an episode was saved under, kept on the account so a withdrawn one can still be named. */
type Labels = Record<string, { title: string | null; show: string | null }>

function EpisodePage({ batch, labels, onRemoved }: { batch: string; labels: Labels; onRemoved: () => void }) {
  const [items, setItems] = useState<ShowEpisodeItem[] | null>()
  const [removeFailed, setRemoveFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let current = true
    loadBookmarks(batch.split(',')).then(
      (rows) => { if (current) setItems(rows) },
      () => { if (current) setItems(null) },
    )
    return () => { current = false }
  }, [batch, attempt])
  if (items === undefined) return <p role="status">Checking episodes…</p>
  if (items === null) return (
    <div role="status">
      Saved episodes could not load.{' '}
      <button type="button" className="underline" onClick={() => { setItems(undefined); setAttempt(attempt + 1) }}>Try again</button>
    </div>
  )
  const unavailable = batch.split(',').filter((id) => !items.some((episode) => episode.id === id))
  const remove = (ids: string[]) => {
    const removed = removeEpisodeBookmarks(ids)
    setRemoveFailed(!removed)
    if (removed) onRemoved()
  }
  return (
    <>
      {unavailable.length > 0 && (
        <div className="mb-3 space-y-2 text-body-sm text-muted">
          <p>Some saved episodes are unavailable here. You can keep their bookmarks for later.</p>
          <ul className="space-y-2">
            {unavailable.map((id) => (
              <li key={id} className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-border bg-surface p-4">
                <span className="min-w-0">
                  <span className="block break-words font-semibold text-text">{labels[id]?.title || 'Saved episode'}</span>
                  <span className="block">
                    {labels[id]?.show ? `${labels[id].show} · ` : ''}No longer available. It may have been withdrawn, or who can listen may have changed.
                  </span>
                </span>
                <button type="button" className="underline" onClick={() => remove([id])}>
                  Remove<span className="sr-only"> {labels[id]?.title || 'this saved episode'}</span>
                </button>
              </li>
            ))}
          </ul>
          <button type="button" className="underline" onClick={() => remove(unavailable)}>
            Remove unavailable bookmarks on this page ({unavailable.length})
          </button>
          {removeFailed && <p role="alert">This browser couldn’t remove the bookmarks. Try again.</p>}
        </div>
      )}
      {items.length > 0 && <ShowEpisodes episodes={items} library saveAction={setEpisodeSaved} />}
    </>
  )
}

export function SavedEpisodes() {
  const ids = [...useEpisodeBookmarks()].filter((id) => /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)).reverse()
  const [requested, setRequested] = useState(0)
  // undefined: still asking the account. null: this browser only (signed out or unreachable).
  const [account, setAccount] = useState<{ labels: Labels; full: boolean } | null>()
  const [round, setRound] = useState(0)
  useEffect(() => {
    let current = true
    const { local, base } = readBookmarkSync()
    syncSavedEpisodes(local, base).then(
      (result) => {
        if (!current) return
        if (!result) {
          setAccount(null)
          return
        }
        // Re-read: a save made while the request was away must survive the merge.
        const now = readBookmarkSync()
        applyBookmarkSync(mergeSavedAfterSync(now.local, base, result.ids), result.ids)
        setAccount({ labels: result.labels, full: result.full })
      },
      () => { if (current) setAccount(null) },
    )
    return () => { current = false }
  }, [round])
  const pages = Math.ceil(ids.length / 8)
  const page = Math.min(requested, Math.max(0, pages - 1))
  const batch = ids.slice(page * 8, page * 8 + 8).join(',')
  const where = account
    ? 'Saved to your account, so they follow you to any device you sign in on. Your latest saves appear first.'
    : 'Saved in this browser. Your latest saves appear first.'
  return (
    <section aria-labelledby="episodes" className="space-y-3">
      <h2 id="episodes" className="text-lead font-semibold">Saved episodes</h2>
      {account?.full && <p role="status" className="text-body-sm text-muted">Your account holds 200 saved episodes. Newer saves stay in this browser until you remove some.</p>}
      {ids.length ? (
        <>
          <p className="text-body-sm text-muted">{where}</p>
          <EpisodePage key={batch} batch={batch} labels={account?.labels ?? {}} onRemoved={() => setRound((n) => n + 1)} />
          {pages > 1 && (
            <nav aria-label="Saved episode pages" className="flex items-center gap-3">
              <button className={buttonClasses('secondary', 'sm')} disabled={!page} onClick={() => setRequested(page - 1)}>Newer</button>
              <span>{page + 1} of {pages}</span>
              <button className={buttonClasses('secondary', 'sm')} disabled={page + 1 >= pages} onClick={() => setRequested(page + 1)}>Older</button>
            </nav>
          )}
        </>
      ) : account === undefined ? (
        <p role="status" className="text-body-sm text-muted">Checking your saved episodes…</p>
      ) : (
        <p className="text-body-sm text-muted">
          {account ? 'Save an episode on a podcast page to find it here on any device.' : 'Save an episode on a podcast page to find it here in this browser.'}
        </p>
      )}
    </section>
  )
}
