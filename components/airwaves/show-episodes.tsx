'use client'

import { useState, useSyncExternalStore } from 'react'
import Link from 'next/link'
import { Bookmark, Play, X } from 'lucide-react'
import { buttonClasses } from '@/components/ui/button'
import { IconButton } from '@/components/ui/icon-button'
import { AirwavesPlayer } from '@/components/airwaves/player'

// Airwaves P3 — the listener EPISODE LIST for a public Show page (ADR-608). A client island so one
// Episode at a time can expand into the real <AirwavesPlayer> (speed control, MediaSession, resume)
// without mounting a heavy transport for every row. The server maps each public FeedEpisode onto the
// flat, serializable `ShowEpisodeItem` shape below (this file never imports `lib/airwaves/*`, keeping
// the server-only data layer out of the client bundle). Voice: plain, no em dashes; DAWN tokens only.

/** One chapter marker, in the shape the player reads. */
export interface ShowEpisodeChapter {
  startSec: number
  title: string
}

/** The flat, serializable Episode a listener row needs. Built on the server from a public FeedEpisode. */
export interface ShowEpisodeItem {
  id: string
  /** The in-page anchor (`#slug`) the RSS item link points at, so a deep link scrolls here. */
  anchor: string
  kind: 'audio' | 'video'
  src: string
  title: string
  description: string | null
  /** Human date label (e.g. "Jan 5, 2026"), or '' when unpublished. */
  dateLabel: string
  /** Human duration label (e.g. "1:01:01"), or '' when unknown. */
  durationLabel: string
  durationSec?: number
  artworkUrl?: string
  posterUrl?: string
  captionsUrl?: string
  transcript?: string
  chapters?: ShowEpisodeChapter[]
  /** The owning Space's name — the player's MediaSession "artist" line. */
  spaceName?: string
}

// Store only public episode ids. Every render joins them to the current
// server-supplied list, so an old bookmark cannot restore a removed source.
const savedKey = 'frequency.airwaves.saved.v1'
function readSaved() {
  try {
    return window.localStorage.getItem(savedKey) ?? ''
  } catch {
    return ''
  }
}
function savedIds(raw: string): Set<string> {
  try {
    const ids: unknown = JSON.parse(raw || '[]')
    if (Array.isArray(ids)) return new Set(ids.filter((id): id is string => typeof id === 'string'))
  } catch {
    // A malformed bookmark list must not stop playback.
  }
  return new Set()
}
function subscribe(update: () => void) {
  const changed = (event: StorageEvent) => {
    if (event.key === savedKey || event.key == null) update()
  }
  window.addEventListener('storage', changed)
  window.addEventListener(savedKey, update)
  return () => {
    window.removeEventListener('storage', changed)
    window.removeEventListener(savedKey, update)
  }
}

export function useEpisodeBookmarks() {
  return savedIds(useSyncExternalStore(subscribe, readSaved, () => ''))
}

function writeSaved(ids: Set<string>) {
  if (ids.size) window.localStorage.setItem(savedKey, JSON.stringify([...ids]))
  else window.localStorage.removeItem(savedKey)
  window.dispatchEvent(new Event(savedKey))
}

// ── Keeping the list on the account ──────────────────────────────────────────────────────────────
// A signed-in member's saves also live on their account, so they follow to another device. This
// browser remembers which ids it and the account last agreed on (`syncedKey`): a save made here
// since then is sent up, a removal made here is sent up, and an id the account dropped on another
// device is dropped here and never sent back. The merge itself is lib/airwaves/saved-sync.ts.
const syncedKey = 'frequency.airwaves.synced.v1'

function readSynced(): Set<string> {
  try {
    return savedIds(window.localStorage.getItem(syncedKey) ?? '')
  } catch {
    return new Set()
  }
}

function writeSynced(ids: Set<string>) {
  try {
    if (ids.size) window.localStorage.setItem(syncedKey, JSON.stringify([...ids]))
    else window.localStorage.removeItem(syncedKey)
  } catch {
    // Without storage the next sync simply treats every local save as new.
  }
}

/** What this browser holds now and what it last agreed with the account. */
export function readBookmarkSync(): { local: string[]; base: string[] } {
  return { local: [...savedIds(readSaved())], base: [...readSynced()] }
}

/** Take the account's list after a sync. `next` is this browser's merged list (the account's ids,
 *  then any local save the account has not taken yet). False when the browser could not store it. */
export function applyBookmarkSync(next: readonly string[], account: readonly string[]): boolean {
  try {
    writeSaved(new Set(next))
    writeSynced(new Set(account))
    return true
  } catch {
    return false
  }
}

function markSynced(id: string, saved: boolean) {
  const synced = readSynced()
  if (saved) synced.add(id)
  else synced.delete(id)
  writeSynced(synced)
}

/** Saves or removes one episode on the signed-in account. Resolves true when the account matches,
 *  false when it is full, null when signed out or unreachable (the browser's own list still holds). */
export type SaveEpisodeAction = (id: string, saved: boolean) => Promise<boolean | null>

// Re-read on click so a save made on a different page survives cleanup.
export function removeEpisodeBookmarks(ids: readonly string[]): boolean {
  try {
    const next = savedIds(window.localStorage.getItem(savedKey) ?? '')
    let changed = false
    for (const id of ids) if (next.delete(id)) changed = true
    if (changed) writeSaved(next)
    return true
  } catch {
    return false
  }
}

export function ShowEpisodes({
  episodes,
  library = false,
  saveAction,
}: {
  episodes: ShowEpisodeItem[]
  library?: boolean
  /** When given, a save or removal is also sent to the signed-in account. */
  saveAction?: SaveEpisodeAction
}) {
  const [activeId, setActiveId] = useState<string | null>(null)
  const [savedFirst, setSavedFirst] = useState(false)
  const [temporary, setTemporary] = useState<Set<string> | null>(null)
  const stored = useEpisodeBookmarks()
  const saved = temporary ?? stored
  const bookmarked = episodes.filter((ep) => saved.has(ep.id))
  // Keep every keyed player and deep link mounted while changing order.
  const ordered = savedFirst ? [...bookmarked, ...episodes.filter((ep) => !saved.has(ep.id))] : episodes

  function toggle(id: string) {
    const next = temporary ? new Set(temporary) : savedIds(readSaved())
    if (saved.has(id)) next.delete(id)
    else next.add(id)
    const nowSaved = next.has(id)
    try {
      writeSaved(next)
      setTemporary(null)
    } catch {
      setTemporary(next)
    }
    // The browser's list is already right. A failed or signed-out call is picked up by the next
    // sync on Listen, which compares this list with the one last agreed with the account.
    void saveAction?.(id, nowSaved).then(
      (matched) => { if (matched === true) markSynced(id, nowSaved) },
      () => {},
    )
  }

  return (
    <>
    {library && temporary && <p role="status" className="text-meta text-muted">Storage unavailable. Changes last until you leave this page.</p>}
    {!library && <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <span role="status" className="text-meta text-muted">
        {temporary ? 'Storage unavailable. Changes last until you leave this page.' :
          bookmarked.length ? `${bookmarked.length} saved from this show` : 'Save an episode to find it in Listen.'}
      </span>
      {bookmarked.length > 0 && !temporary && (
        <Link href="/apps/listen" className="text-body-sm font-semibold text-primary underline">Open Listen</Link>
      )}
      {(bookmarked.length > 0 || savedFirst) && (
        <button
          type="button"
          className={buttonClasses(savedFirst ? 'primarySoft' : 'secondary', 'sm')}
          aria-pressed={savedFirst}
          onClick={() => setSavedFirst(!savedFirst)}
        >
          Saved first
        </button>
      )}
    </div>}
    <ol className="flex flex-col gap-3">
      {ordered.map((ep) => {
        const active = ep.id === activeId
        return (
          <li
            key={ep.id}
            id={ep.anchor}
            className="scroll-mt-24 rounded-card border border-border bg-surface p-5 lift-1"
          >
            <div className="flex items-start gap-4">
              <IconButton
                label={active ? `Close ${ep.title}` : `Play ${ep.title}`}
                variant="filled"
                size="lg"
                onClick={() => setActiveId(active ? null : ep.id)}
                aria-pressed={active}
                className="mt-0.5 shrink-0 focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
              >
                {active ? <X className="h-5 w-5" aria-hidden /> : <Play className="h-5 w-5" aria-hidden />}
              </IconButton>

              <div className="min-w-0 flex-1">
                <h3 className="text-body font-bold leading-tight text-text">{ep.title}</h3>
                {(ep.dateLabel || ep.durationLabel) && (
                  <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-meta text-subtle">
                    {ep.dateLabel && <span>{ep.dateLabel}</span>}
                    {ep.dateLabel && ep.durationLabel && <span aria-hidden>·</span>}
                    {ep.durationLabel && <span className="tabular-nums">{ep.durationLabel}</span>}
                  </p>
                )}
                {ep.description && (
                  <p className="mt-2 line-clamp-3 text-body-sm leading-relaxed text-muted">{ep.description}</p>
                )}
              </div>
              <IconButton
                label={saved.has(ep.id) ? `Remove ${ep.title} from saved episodes` : `Save ${ep.title} in this browser`}
                onClick={() => toggle(ep.id)}
                className="shrink-0"
              >
                <Bookmark className={saved.has(ep.id) ? 'h-5 w-5 fill-current text-primary' : 'h-5 w-5'} aria-hidden />
              </IconButton>
            </div>

            {active && (
              <div className="mt-4">
                <AirwavesPlayer
                  id={ep.id}
                  kind={ep.kind}
                  src={ep.src}
                  title={ep.title}
                  posterUrl={ep.posterUrl}
                  artworkUrl={ep.artworkUrl}
                  durationSec={ep.durationSec}
                  captionsUrl={ep.captionsUrl}
                  transcript={ep.transcript}
                  chapters={ep.chapters}
                  spaceName={ep.spaceName}
                  autoPlay
                />
              </div>
            )}
          </li>
        )
      })}
    </ol>
    </>
  )
}
